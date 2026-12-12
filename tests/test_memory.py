"""Tests for Geniffy memory round-trip, space isolation, and SQLite ledger balance computation.

Run directly from repository root:
    python tests/test_memory.py
"""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from unittest.mock import MagicMock, patch

ROOT = Path(__file__).resolve().parents[1]
_VENV_PY = ROOT / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
if sys.prefix == sys.base_prefix and _VENV_PY.exists():
    raise SystemExit(subprocess.call([str(_VENV_PY), str(Path(__file__).resolve()), *sys.argv[1:]]))

from dotenv import load_dotenv

load_dotenv(ROOT / ".env")
sys.path.insert(0, str(ROOT / "backend"))


def test_geniffy_roundtrip_and_cleanup() -> tuple[bool, str]:
    """Create a temporary Geniffy space, add a note, wait via sources.wait(), assert briefing recalls it,
    and always delete the test space in try/finally."""
    api_key = os.environ.get("GENIFFY_API_KEY", "").strip()
    if not api_key:
        return (
            False,
            "GENIFFY_API_KEY is not set in environment or .env (required for live Geniffy round-trip test).",
        )

    from geniffy import Geniffy

    client = Geniffy(api_key=api_key)
    test_space = f"test_digikhata_{uuid.uuid4().hex[:12]}"
    note = (
        "Customer R.K. Sharma (also called Sharma uncle) buys Ashirvaad 5kg atta "
        "and settles his udhaar account on the 5th of every month."
    )

    try:
        mem = client.space(test_space)
        source = mem.memories.add(note, title="DigiKhata test note", timezone="+05:30")
        waited = mem.sources.wait(source.id)
        assert waited.status == "learned", f"Expected learned status, got {waited.status} ({waited.error})"

        briefing = mem.briefing(cue="When does Sharma uncle settle his udhaar atta?")
        assert briefing and briefing.strip(), "Expected non-empty briefing after sources.wait()"
        low = briefing.lower()
        assert (
            "sharma" in low or "ashirvaad" in low or "5th" in low or "atta" in low
        ), f"Expected briefing to mention saved note, got: {briefing}"
        return True, f"Recalled briefing from temporary space '{test_space}' and cleaned up."
    finally:
        try:
            client.forget_space(test_space)
        except Exception as cleanup_exc:
            print(f"  [WARN] Cleanup forget_space({test_space}) failed: {cleanup_exc}")


def test_space_isolation_no_override() -> tuple[bool, str]:
    """Prove request body, query string, and headers cannot override the authenticated user's Geniffy space."""
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "isolation_test.db"
        from app.config import settings
        from app.db import get_db, init_db
        from app.seed import seed_if_empty
        from app.main import app
        from fastapi.testclient import TestClient

        orig_db = settings.database_path
        orig_llm = settings.llm_provider
        settings.database_path = db_path
        settings.llm_provider = "fallback"
        try:
            init_db(db_path)
            seed_if_empty()

            called_spaces: list[str] = []
            forgotten_spaces: list[str] = []

            class SpySpace:
                def __init__(self, name: str):
                    self.name = name

                def briefing(self, **kwargs):
                    return "Sharma ji prefers Ashirvaad atta."

                def search(self, q, **kwargs):
                    return []

                def context_full(self, question, **kwargs):
                    return {"context": "Nothing stored.", "memories": [], "empty": True}

                @property
                def memories(self):
                    outer = self
                    mock_mem = MagicMock()
                    mock_mem.list.return_value = MagicMock(memories=[], total=0, counts={})
                    mock_mem.add.return_value = MagicMock(id="src_1", status="reading", facts=0)
                    return mock_mem

            class SpyClient:
                def space(self, space_name: str):
                    called_spaces.append(space_name)
                    return SpySpace(space_name)

                def forget_space(self, space_name: str):
                    forgotten_spaces.append(space_name)
                    return {"deleted": True}

            spy = SpyClient()
            with patch("app.services.geniffy_service.get_geniffy_client", return_value=spy):
                with TestClient(app) as client:
                    login_resp = client.post(
                        "/api/auth/login",
                        json={"email": "ramesh@kirana-demo.in", "password": "demo1234"},
                    )
                    assert login_resp.status_code == 200, login_resp.text

                    # Attempt overrides via query, JSON body, and X-Geniffy-Space header
                    r1 = client.get(
                        "/api/memory?space=user_2&user_id=2",
                        headers={"X-Geniffy-Space": "user_2"},
                    )
                    assert r1.status_code == 200
                    assert r1.json()["space"] == "user_1"

                    r2 = client.post(
                        "/api/messages/extract",
                        json={"message": "2 kg atta", "space": "user_2", "user_id": 2},
                        headers={"X-Geniffy-Space": "user_2"},
                    )
                    assert r2.status_code == 200

                    r3 = client.post(
                        "/api/chat",
                        json={"message": "How much does Sharma ji owe?", "space": "user_2", "user_id": 2},
                        headers={"X-Geniffy-Space": "user_2"},
                    )
                    assert r3.status_code == 200

                    r4 = client.post(
                        "/api/memory/forget",
                        json={"confirmation": "FORGET", "space": "user_2", "user_id": 2},
                        headers={"X-Geniffy-Space": "user_2"},
                    )
                    assert r4.status_code == 200
                    assert r4.json()["space"] == "user_1"

            assert called_spaces, "Expected Geniffy space() to be invoked"
            assert all(s == "user_1" for s in called_spaces), f"Space leak detected: {called_spaces}"
            assert forgotten_spaces == ["user_1"], f"Unexpected forget_space targets: {forgotten_spaces}"

            # Verify Shopkeeper 2 SQLite records remain completely intact
            with get_db(db_path) as conn:
                u1_cnt = conn.execute("SELECT COUNT(*) FROM customers WHERE shopkeeper_id = 1").fetchone()[0]
                u2_cnt = conn.execute("SELECT COUNT(*) FROM customers WHERE shopkeeper_id = 2").fetchone()[0]
                assert u1_cnt == 0, f"Expected user_1 customers cleared, got {u1_cnt}"
                assert u2_cnt == 8, f"Expected user_2 customers untouched (8), got {u2_cnt}"

            return True, "All space calls stayed bound to authenticated 'user_1'; user_2 untouched."
        finally:
            settings.database_path = orig_db
            settings.llm_provider = orig_llm


def test_ledger_balance_computation() -> tuple[bool, str]:
    """Prove balances are computed solely from immutable ledger_entries across orders, payments, and adjustments."""
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "ledger_test.db"
        from app.auth import hash_password
        from app.config import settings
        from app.db import compute_customer_balance, get_db, init_db
        from app.services.ledger_service import (
            create_customer,
            get_customer_detail,
            record_adjustment,
            record_confirmed_message,
            record_payment,
        )

        orig_db = settings.database_path
        orig_llm = settings.llm_provider
        settings.database_path = db_path
        settings.llm_provider = "fallback"
        try:
            init_db(db_path)
            with get_db(db_path) as conn:
                cur = conn.execute(
                    "INSERT INTO shopkeepers (email, name, shop_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                    ("shop@test.in", "Test Owner", "Test Store", hash_password("secret"), "2026-12-01T00:00:00Z"),
                )
                shop_id = int(cur.lastrowid)

            cust = create_customer(shop_id, "Rekha Test", phone="9000012345")
            cid = cust["id"]

            # 1. Credit order of 340
            r1 = record_confirmed_message(
                shopkeeper_id=shop_id,
                customer_id=cid,
                new_customer_name=None,
                new_customer_phone=None,
                msg_type="order",
                credit_or_paid="credit",
                items=[
                    {"name": "Atta", "qty": 5, "unit": "kg", "unit_price": 48.0, "line_total": 240.0},
                    {"name": "Sugar", "qty": 2, "unit": "kg", "unit_price": 50.0, "line_total": 100.0},
                ],
                payment_amount=None,
                raw_text="5 kg atta 240, 2 kg sugar 100 likh lena",
            )
            assert r1["balance"] == 340.0, f"Expected 340.0, got {r1['balance']}"

            # 2. Partial payment order: 264 goods, 150 paid now -> +114 -> 454.0
            r2 = record_confirmed_message(
                shopkeeper_id=shop_id,
                customer_id=cid,
                new_customer_name=None,
                new_customer_phone=None,
                msg_type="order",
                credit_or_paid="partial",
                items=[
                    {"name": "Milk", "qty": 4, "unit": "litre", "unit_price": 66.0, "line_total": 264.0},
                ],
                payment_amount=150.0,
                raw_text="4 litre milk 264 ka hua, 150 abhi le lo",
            )
            assert r2["balance"] == 454.0, f"Expected 454.0, got {r2['balance']}"

            # 3. Payment of 200 -> 254.0
            r3 = record_payment(shop_id, cid, 200.0, note="UPI received")
            assert r3["balance"] == 254.0, f"Expected 254.0, got {r3['balance']}"

            # 4. Credit adjustment of 54 (discount) -> 200.0
            r4 = record_adjustment(shop_id, cid, "credit", 54.0, "Damaged pack discount")
            assert r4["balance"] == 200.0, f"Expected 200.0, got {r4['balance']}"

            # 5. Debit adjustment of 25 -> 225.0
            r5 = record_adjustment(shop_id, cid, "debit", 25.0, "Delivery charge missed")
            assert r5["balance"] == 225.0, f"Expected 225.0, got {r5['balance']}"

            detail = get_customer_detail(shop_id, cid)
            assert detail["customer"]["balance"] == 225.0
            assert len(detail["ledger_entries"]) == 6, (
                f"Expected 6 immutable ledger entries, got {len(detail['ledger_entries'])}"
            )
            with get_db(db_path) as conn:
                assert compute_customer_balance(conn, shop_id, cid) == 225.0

            return True, "Balances computed accurately (340 -> 454 -> 254 -> 200 -> 225) across 6 immutable entries."
        finally:
            settings.database_path = orig_db
            settings.llm_provider = orig_llm


def test_firebase_auth_token_exchange() -> tuple[bool, str]:
    """Verify POST /api/auth/firebase rejects invalid tokens and provisions an isolated shopkeeper + cookie."""
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "firebase_auth_test.db"
        from app.config import settings
        from app.db import init_db
        from app.seed import seed_if_empty
        from app.main import app
        from fastapi.testclient import TestClient

        orig_db = settings.database_path
        orig_llm = settings.llm_provider
        settings.database_path = db_path
        settings.llm_provider = "fallback"
        try:
            init_db(db_path)
            seed_if_empty()

            with TestClient(app) as client:
                bad = client.post(
                    "/api/auth/firebase",
                    json={"id_token": "not-a-valid-jwt-token"},
                )
                assert bad.status_code == 401, f"Expected 401 for bad token, got {bad.status_code}"

                fake_claims = {
                    "user_id": "fb_uid_demo_google_1",
                    "sub": "fb_uid_demo_google_1",
                    "email": "meena.store@gmail.com",
                    "email_verified": True,
                    "name": "Meena Gupta",
                }
                with patch(
                    "app.routers.auth_router._verify_firebase_token",
                    return_value=fake_claims,
                ):
                    first = client.post(
                        "/api/auth/firebase",
                        json={"id_token": "mock.valid.firebase.jwt", "shop_name": "Meena Provision"},
                    )
                    assert first.status_code == 200, first.text
                    data1 = first.json()
                    assert data1["is_new_user"] is True
                    assert data1["shop_name"] == "Meena Provision"
                    assert data1["id"] > 2

                    sess = client.get("/api/auth/session")
                    assert sess.status_code == 200
                    assert sess.json()["authenticated"] is True
                    assert sess.json()["user"]["id"] == data1["id"]

                    second = client.post(
                        "/api/auth/firebase",
                        json={"id_token": "mock.valid.firebase.jwt"},
                    )
                    assert second.status_code == 200, second.text
                    data2 = second.json()
                    assert data2["is_new_user"] is False
                    assert data2["id"] == data1["id"]

            return True, "Invalid Firebase tokens rejected (401); valid claims provisioned isolated shopkeeper & cookie."
        finally:
            settings.database_path = orig_db
            settings.llm_provider = orig_llm


def test_multilang_marathi_gujarati_support() -> tuple[bool, str]:
    """Verify Marathi and Gujarati extraction + multi-language payment reminders."""
    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "multilang_test.db"
        from app.config import settings
        from app.db import init_db
        from app.seed import seed_if_empty
        from app.services.extractor import _fallback_extract, _load_shopkeeper_customers
        from app.services.ledger_service import build_payment_reminder

        orig_db = settings.database_path
        orig_llm = settings.llm_provider
        settings.database_path = db_path
        settings.llm_provider = "fallback"
        try:
            init_db(db_path)
            seed_if_empty()
            customers = _load_shopkeeper_customers(1)

            # Marathi credit order with Marathi digits/number words
            mr_ext = _fallback_extract(
                "मीना जी: दादा दोन किलो तांदूळ आणि अर्धा किलो साखर खात्यावर लिहा",
                customers,
            )
            assert mr_ext["type"] == "order", f"Expected Marathi order, got {mr_ext}"
            assert mr_ext["credit_or_paid"] == "credit"
            assert len(mr_ext["items"]) == 2, f"Expected 2 Marathi items, got {mr_ext['items']}"
            assert mr_ext["items"][0]["qty"] == 2.0
            assert mr_ext["items"][1]["qty"] == 0.5
            assert mr_ext["customer_name"] == "Meena Nair", f"Expected Meena Nair, got {mr_ext['customer_name']}"

            # Gujarati UPI payment with Gujarati numerals
            gu_ext = _fallback_extract(
                "રેખા દીદી: ૨૦૦ રૂપિયા UPI થી જમા કર્યા છે",
                customers,
            )
            assert gu_ext["type"] == "payment", f"Expected Gujarati payment, got {gu_ext}"
            assert gu_ext["payment_amount"] == 200.0, f"Expected 200.0, got {gu_ext['payment_amount']}"
            assert gu_ext["customer_name"] == "Rekha Gupta", f"Expected Rekha Gupta, got {gu_ext['customer_name']}"

            # Polite reminders across all 4 languages
            cust_id = mr_ext["matched_customer_id"]
            assert cust_id is not None
            r_en = build_payment_reminder(1, "Ramesh Kirana Store", cust_id, lang="en")
            r_hi = build_payment_reminder(1, "Ramesh Kirana Store", cust_id, lang="hi")
            r_mr = build_payment_reminder(1, "Ramesh Kirana Store", cust_id, lang="mr")
            r_gu = build_payment_reminder(1, "Ramesh Kirana Store", cust_id, lang="gu")
            assert "balance" in r_en["draft"].lower()
            assert "baaki" in r_hi["draft"].lower()
            assert "नमस्कार" in r_mr["draft"] and "खात्यात" in r_mr["draft"]
            assert "નમસ્તે" in r_gu["draft"] and "ખાતામાં" in r_gu["draft"]

            return True, "Marathi + Gujarati extraction and 4-language reminders (EN/HI/MR/GU) verified."
        finally:
            settings.database_path = orig_db
            settings.llm_provider = orig_llm


def main() -> int:
    tests = [
        ("test_geniffy_roundtrip_and_cleanup", test_geniffy_roundtrip_and_cleanup),
        ("test_space_isolation_no_override", test_space_isolation_no_override),
        ("test_ledger_balance_computation", test_ledger_balance_computation),
        ("test_firebase_auth_token_exchange", test_firebase_auth_token_exchange),
        ("test_multilang_marathi_gujarati_support", test_multilang_marathi_gujarati_support),
    ]

    all_passed = True
    print("=" * 68)
    print("DigiKhata Test Suite")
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
