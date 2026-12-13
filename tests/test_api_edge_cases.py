"""Integration & edge-case tests for intake idempotency, multi-tenant authz, session security,
Geniffy outage resilience, and ledger boundary math.

Run directly from repository root:
    python tests/test_api_edge_cases.py
"""

from __future__ import annotations

import logging
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
_VENV_PY = ROOT / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
if sys.prefix == sys.base_prefix and _VENV_PY.exists():
    raise SystemExit(subprocess.call([str(_VENV_PY), str(Path(__file__).resolve()), *sys.argv[1:]]))

sys.path.insert(0, str(ROOT / "backend"))


@contextmanager
def isolated_test_env() -> Iterator[Path]:
    """Provide an isolated seeded SQLite DB and offline fallback LLM mode per test."""
    from app.config import settings
    from app.db import init_db
    from app.seed import seed_if_empty

    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "edge_cases.db"
        orig_db = settings.database_path
        orig_llm = settings.llm_provider
        settings.database_path = db_path
        settings.llm_provider = "fallback"
        try:
            init_db(db_path)
            seed_if_empty()
            yield db_path
        finally:
            settings.database_path = orig_db
            settings.llm_provider = orig_llm


def test_intake_confirm_idempotency_and_rollback() -> tuple[bool, str]:
    """Ensure confirming an intake card is idempotent (409 on replay/dismissed) and rolls back on 400."""
    from fastapi.testclient import TestClient
    from app.db import get_db
    from app.main import app

    with isolated_test_env() as db_path:
        with patch("app.services.geniffy_service.get_geniffy_client", return_value=None):
            with TestClient(app) as client:
                login = client.post(
                    "/api/auth/login",
                    json={"email": "ramesh@kirana-demo.in", "password": "demo1234"},
                )
                assert login.status_code == 200, login.text

                # 1. Extract an order with missing price
                ext_res = client.post(
                    "/api/messages/extract",
                    json={"message": "Rekha didi: 2 kg makhana bhej dena"},
                )
                assert ext_res.status_code == 200, ext_res.text
                payload = ext_res.json()
                intake_id = payload["intake_id"]
                cust_id = payload["extraction"]["matched_customer_id"]
                assert cust_id is not None

                before_orders = len(client.get(f"/api/customers/{cust_id}").json()["orders"])
                before_balance = float(client.get(f"/api/customers/{cust_id}").json()["customer"]["balance"])

                # 2. Invalid confirmation (missing price -> 400) must roll back claim so card stays pending
                bad_confirm = client.post(
                    "/api/messages/confirm",
                    json={
                        "intake_id": intake_id,
                        "raw_text": "Rekha didi: 2 kg makhana bhej dena",
                        "customer_id": cust_id,
                        "type": "order",
                        "credit_or_paid": "credit",
                        "items": [{"name": "Makhana", "qty": 2, "unit": "kg", "line_total": None}],
                    },
                )
                assert bad_confirm.status_code == 400, f"Expected 400 for missing price, got {bad_confirm.status_code}"
                with get_db(db_path) as conn:
                    st = conn.execute("SELECT status FROM intake_messages WHERE id = ?", (intake_id,)).fetchone()["status"]
                    assert st == "pending", f"Expected rolled-back 'pending' status, got {st}"

                # 3. Valid confirmation succeeds and adds exactly 1 order + debit
                good_payload = {
                    "intake_id": intake_id,
                    "raw_text": "Rekha didi: 2 kg makhana bhej dena",
                    "customer_id": cust_id,
                    "type": "order",
                    "credit_or_paid": "credit",
                    "items": [{"name": "Makhana", "qty": 2, "unit": "kg", "unit_price": 250, "line_total": 500}],
                }
                ok_confirm = client.post("/api/messages/confirm", json=good_payload)
                assert ok_confirm.status_code == 200, ok_confirm.text
                assert ok_confirm.json()["ledger"]["balance"] == round(before_balance + 500.0, 2)

                # 4. Replay of the same intake_id returns 409 Conflict and writes ZERO duplicate orders
                replay = client.post("/api/messages/confirm", json=good_payload)
                assert replay.status_code == 409, f"Expected 409 on replay, got {replay.status_code}"

                after_detail = client.get(f"/api/customers/{cust_id}").json()
                assert len(after_detail["orders"]) == before_orders + 1, "Duplicate order inserted on replay!"
                assert after_detail["customer"]["balance"] == round(before_balance + 500.0, 2)

                # 5. Dismissed intake card cannot be confirmed later (409)
                ext2 = client.post("/api/messages/extract", json={"message": "Sharma ji: 1 kg atta"}).json()
                intake2 = ext2["intake_id"]
                dis = client.post(f"/api/messages/{intake2}/dismiss")
                assert dis.status_code == 200
                confirm_dismissed = client.post(
                    "/api/messages/confirm",
                    json={
                        "intake_id": intake2,
                        "raw_text": "Sharma ji: 1 kg atta",
                        "customer_id": cust_id,
                        "type": "order",
                        "credit_or_paid": "credit",
                        "items": [{"name": "Atta", "qty": 1, "unit": "kg", "line_total": 45}],
                    },
                )
                assert confirm_dismissed.status_code == 409, (
                    f"Expected 409 on dismissed card confirm, got {confirm_dismissed.status_code}"
                )

    return True, "Missing-price rollback preserves pending status; replay & dismissed confirmations rejected (409)."


def test_cross_tenant_isolation_ledger_and_intake() -> tuple[bool, str]:
    """Ensure shopkeeper 1 cannot inspect, mutate, pay, adjust, confirm, or dismiss shopkeeper 2 records."""
    from fastapi.testclient import TestClient
    from app.main import app

    with isolated_test_env():
        with patch("app.services.geniffy_service.get_geniffy_client", return_value=None):
            with TestClient(app) as client_u2, TestClient(app) as client_u1:
                assert client_u2.post(
                    "/api/auth/login",
                    json={"email": "sunita@provision-demo.in", "password": "demo1234"},
                ).status_code == 200
                u2_dash = client_u2.get("/api/dashboard").json()
                u2_cust_id = u2_dash["customers"][0]["id"]
                u2_orig_bal = u2_dash["customers"][0]["balance"]
                u2_intake_id = client_u2.post(
                    "/api/messages/extract",
                    json={"message": "Patel ji: 1 kg sugar 50"},
                ).json()["intake_id"]

                assert client_u1.post(
                    "/api/auth/login",
                    json={"email": "ramesh@kirana-demo.in", "password": "demo1234"},
                ).status_code == 200

                assert client_u1.get(f"/api/customers/{u2_cust_id}").status_code == 404
                assert (
                    client_u1.post(
                        f"/api/customers/{u2_cust_id}/payment",
                        json={"amount": 100, "note": "cross-tenant probe"},
                    ).status_code
                    == 404
                )
                assert (
                    client_u1.post(
                        f"/api/customers/{u2_cust_id}/adjustment",
                        json={"direction": "credit", "amount": 50, "reason": "tamper"},
                    ).status_code
                    == 404
                )
                assert client_u1.get(f"/api/customers/{u2_cust_id}/reminder").status_code == 404
                assert client_u1.post(f"/api/messages/{u2_intake_id}/dismiss").status_code == 404
                assert (
                    client_u1.post(
                        "/api/messages/confirm",
                        json={
                            "intake_id": u2_intake_id,
                            "raw_text": "Patel ji: 1 kg sugar 50",
                            "customer_id": u2_cust_id,
                            "type": "order",
                            "credit_or_paid": "credit",
                            "items": [{"name": "Sugar", "qty": 1, "unit": "kg", "line_total": 50}],
                        },
                    ).status_code
                    == 404
                )

                u2_bal_after = client_u2.get(f"/api/customers/{u2_cust_id}").json()["customer"]["balance"]
                assert u2_bal_after == u2_orig_bal, "Cross-tenant probes altered user_2 balance!"

    return True, "All cross-tenant customer, payment, adjustment, reminder, and intake routes returned 404."


def test_session_cookie_auth_boundaries() -> tuple[bool, str]:
    """Verify unauthenticated and tampered/expired session cookies cannot access protected APIs."""
    from fastapi.testclient import TestClient
    from app.auth import create_session_token, verify_session_token
    from app.config import settings
    from app.main import app

    with isolated_test_env():
        with TestClient(app) as client:
            sess = client.get("/api/auth/session")
            assert sess.status_code == 200
            assert sess.json() == {"authenticated": False, "user": None}

            for path in ("/api/dashboard", "/api/customers", "/api/messages/samples", "/api/memory", "/api/chat"):
                r = client.get(path)
                assert r.status_code == 401, f"Expected 401 on {path}, got {r.status_code}"

            # Tampered signature cookie rejected (mutate active byte in signature)
            valid_tok = create_session_token(1)
            payload_b64, sig_b64 = valid_tok.split(".", 1)
            tampered = f"{payload_b64}.{('X' if sig_b64[0] != 'X' else 'Y')}{sig_b64[1:]}"
            assert verify_session_token(tampered) is None
            client.cookies.set(settings.cookie_name, tampered)
            assert client.get("/api/dashboard").status_code == 401

            # Tampered payload (attempting uid escalation without re-signing) rejected
            forged_payload = "eyJ1aWQiOjIsImV4cCI6OTk5OTk5OTk5OX0"
            assert verify_session_token(f"{forged_payload}.{sig_b64}") is None

            # Expired token rejected cleanly
            with patch("app.auth.time.time", side_effect=[1000, 1000 + settings.session_ttl_seconds + 10]):
                expired_tok = create_session_token(1)
                assert verify_session_token(expired_tok) is None

    return True, "Unauthenticated, tampered, and expired session tokens properly rejected (401)."


def test_geniffy_outage_degradation_and_no_secret_leak() -> tuple[bool, str]:
    """Verify SQLite ledger works on Geniffy 503 outage, logs X-Request-ID, and never leaks secrets."""
    from fastapi.testclient import TestClient
    from geniffy import GeniffyError
    from app.config import settings
    from app.main import app

    class BrokenMemories:
        def list(self, **kwargs):
            raise GeniffyError("Service Unavailable", status=503, code="upstream_503", request_id="req_test_outage_503")

        def add(self, *args, **kwargs):
            raise GeniffyError("Service Unavailable", status=503, code="upstream_503", request_id="req_test_outage_503")

        def correct(self, *args, **kwargs):
            raise GeniffyError("Service Unavailable", status=503, code="upstream_503", request_id="req_test_outage_503")

    class BrokenSpace:
        def briefing(self, **kwargs):
            raise GeniffyError("Service Unavailable", status=503, code="upstream_503", request_id="req_test_outage_503")

        def context_full(self, *args, **kwargs):
            raise GeniffyError("Service Unavailable", status=503, code="upstream_503", request_id="req_test_outage_503")

        def search(self, *args, **kwargs):
            raise GeniffyError("Service Unavailable", status=503, code="upstream_503", request_id="req_test_outage_503")

        @property
        def memories(self):
            return BrokenMemories()

    class BrokenClient:
        def space(self, _name: str):
            return BrokenSpace()

        def forget_space(self, _name: str):
            raise GeniffyError("Service Unavailable", status=503, code="upstream_503", request_id="req_test_outage_503")

    captured_logs: list[str] = []

    class CaptureHandler(logging.Handler):
        def emit(self, record):
            captured_logs.append(self.format(record))

    geniffy_logger = logging.getLogger("digikhata.geniffy")
    handler = CaptureHandler()
    geniffy_logger.addHandler(handler)

    fake_secret = "gnf_live_SECRET_SHOULD_NEVER_LEAK"
    orig_key = settings.geniffy_api_key
    settings.geniffy_api_key = fake_secret
    try:
        with isolated_test_env():
            with patch("app.services.geniffy_service.get_geniffy_client", return_value=BrokenClient()):
                with TestClient(app) as client:
                    assert client.post(
                        "/api/auth/login",
                        json={"email": "ramesh@kirana-demo.in", "password": "demo1234"},
                    ).status_code == 200

                    cust = client.get("/api/customers").json()["customers"][0]
                    orig_bal = cust["balance"]

                    ext = client.post("/api/messages/extract", json={"message": f"{cust['name']}: 2 kg dal 240"})
                    assert ext.status_code == 200
                    assert ext.json()["memory_warning"]

                    conf = client.post(
                        "/api/messages/confirm",
                        json={
                            "intake_id": ext.json()["intake_id"],
                            "raw_text": f"{cust['name']}: 2 kg dal 240",
                            "customer_id": cust["id"],
                            "type": "order",
                            "credit_or_paid": "credit",
                            "items": [{"name": "Dal", "qty": 2, "unit": "kg", "line_total": 240}],
                        },
                    )
                    assert conf.status_code == 200
                    assert conf.json()["ledger"]["balance"] == round(orig_bal + 240.0, 2)
                    assert conf.json()["memory_saved"] is False
                    assert conf.json()["memory_warning"]

                    chat = client.post("/api/chat", json={"message": "Total udhaar summary"})
                    assert chat.status_code == 200
                    assert "Total Outstanding Udhaar" in chat.json()["reply"]
                    assert chat.json()["memory_warning"]

                    rem = client.get(f"/api/customers/{cust['id']}/reminder?lang=en")
                    assert rem.status_code == 200
                    assert rem.json()["memory_warning"]

                    mem = client.get("/api/memory")
                    assert mem.status_code == 200
                    assert mem.json()["memory_warning"]

                    corr = client.post(
                        "/api/memory/correct",
                        json={"memory_id": 1, "corrected_text": "test"},
                    )
                    assert corr.status_code == 502

                    combined_responses = " ".join(
                        [ext.text, conf.text, chat.text, rem.text, mem.text, corr.text]
                    )
                    assert fake_secret not in combined_responses
                    assert "Traceback" not in combined_responses

        combined_logs = "\n".join(captured_logs)
        assert "req_test_outage_503" in combined_logs, f"Expected request_id in logs, got: {combined_logs}"
        assert fake_secret not in combined_logs, "API key leaked into logs!"
    finally:
        settings.geniffy_api_key = orig_key
        geniffy_logger.removeHandler(handler)

    return True, "Geniffy 503 outage degraded gracefully; SQLite worked, X-Request-ID logged, zero key/traceback leaks."


def test_ledger_overpayment_and_validation_boundaries() -> tuple[bool, str]:
    """Verify overpayment advance credits, partial payments, and negative/blank input rejection."""
    from fastapi.testclient import TestClient
    from app.main import app

    with isolated_test_env():
        with patch("app.services.geniffy_service.get_geniffy_client", return_value=None):
            with TestClient(app) as client:
                assert client.post(
                    "/api/auth/login",
                    json={"email": "ramesh@kirana-demo.in", "password": "demo1234"},
                ).status_code == 200

                cust = client.post(
                    "/api/customers",
                    json={"name": "Edge Case Buyer", "phone": "9876543210", "aliases": ["Buyer ji"]},
                ).json()["customer"]
                assert cust["phone_masked"].endswith("3210") and "98765" not in cust["phone_masked"]
                cid = cust["id"]

                # Partial payment order: 300 total, 120 paid -> balance 180
                r_part = client.post(
                    "/api/messages/confirm",
                    json={
                        "raw_text": "3 kg sugar 300 paid 120",
                        "customer_id": cid,
                        "type": "order",
                        "credit_or_paid": "partial",
                        "items": [{"name": "Sugar", "qty": 3, "unit": "kg", "line_total": 300}],
                        "payment_amount": 120,
                    },
                )
                assert r_part.status_code == 200
                assert r_part.json()["ledger"]["balance"] == 180.0

                # Overpayment creates clean -50 advance balance (50 credit left)
                r_pay = client.post(f"/api/customers/{cid}/payment", json={"amount": 230, "note": "Advance UPI"})
                assert r_pay.status_code == 200
                assert r_pay.json()["payment"]["balance"] == -50.0

                # Invalid zero/negative payment & blank adjustment reason rejected
                assert client.post(f"/api/customers/{cid}/payment", json={"amount": 0}).status_code == 422
                assert client.post(f"/api/customers/{cid}/payment", json={"amount": -10}).status_code == 422
                assert (
                    client.post(
                        f"/api/customers/{cid}/adjustment",
                        json={"direction": "debit", "amount": 10, "reason": "  "},
                    ).status_code
                    == 400
                )

                detail = client.get(f"/api/customers/{cid}").json()
                assert detail["customer"]["balance"] == -50.0
                # ledger_entries is returned newest-first
                assert detail["ledger_entries"][0]["running_balance"] == -50.0

    return True, "Partial payment, advance overpayment (-50), phone masking, and invalid input rejections verified."


def main() -> int:
    tests = [
        ("test_intake_confirm_idempotency_and_rollback", test_intake_confirm_idempotency_and_rollback),
        ("test_cross_tenant_isolation_ledger_and_intake", test_cross_tenant_isolation_ledger_and_intake),
        ("test_session_cookie_auth_boundaries", test_session_cookie_auth_boundaries),
        ("test_geniffy_outage_degradation_and_no_secret_leak", test_geniffy_outage_degradation_and_no_secret_leak),
        ("test_ledger_overpayment_and_validation_boundaries", test_ledger_overpayment_and_validation_boundaries),
    ]

    all_passed = True
    print("=" * 68)
    print("DigiKhata Edge-Case & Security Test Suite")
    print("=" * 68)
    for name, fn in tests:
        try:
            ok, msg = fn()
        except Exception as exc:
            ok, msg = False, f"{type(exc).__name__}: {exc}"
        status_tag = "PASS" if ok else "FAIL"
        print(f"[{status_tag}] {name}: {msg}")
        if not ok:
            all_passed = False
    print("=" * 68)
    print(f"OVERALL: {'PASS' if all_passed else 'FAIL'}")
    return 0 if all_passed else 1


if __name__ == "__main__":
    raise SystemExit(main())
