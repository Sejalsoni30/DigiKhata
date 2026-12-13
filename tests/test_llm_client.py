"""Unit tests for the shared multi-provider LLM client and safe error logging.

Run directly from repository root:
    python tests/test_llm_client.py
"""

from __future__ import annotations

import json
import logging
import subprocess
import sys
import tempfile
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from unittest.mock import patch

import httpx

ROOT = Path(__file__).resolve().parents[1]
_VENV_PY = ROOT / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
if sys.prefix == sys.base_prefix and _VENV_PY.exists():
    raise SystemExit(subprocess.call([str(_VENV_PY), str(Path(__file__).resolve()), *sys.argv[1:]]))

sys.path.insert(0, str(ROOT / "backend"))


@contextmanager
def llm_settings_override(
    *,
    provider: str = "auto",
    model: str = "",
    openai_key: str = "",
    gemini_key: str = "",
    anthropic_key: str = "",
) -> Iterator[None]:
    from app.config import settings

    orig = (
        settings.llm_provider,
        settings.llm_model,
        settings.openai_api_key,
        settings.gemini_api_key,
        settings.anthropic_api_key,
    )
    settings.llm_provider = provider
    settings.llm_model = model
    settings.openai_api_key = openai_key
    settings.gemini_api_key = gemini_key
    settings.anthropic_api_key = anthropic_key
    try:
        yield
    finally:
        (
            settings.llm_provider,
            settings.llm_model,
            settings.openai_api_key,
            settings.gemini_api_key,
            settings.anthropic_api_key,
        ) = orig


def _mock_client_factory(transport: httpx.MockTransport):
    real_client = httpx.Client

    def _factory(*args, **kwargs):
        kwargs["transport"] = transport
        return real_client(*args, **kwargs)

    return _factory


def test_provider_selection_and_model_resolution() -> tuple[bool, str]:
    """Verify explicit, auto-priority, fallback, and custom model selection."""
    from app.services.llm_client import resolve_llm_model, select_llm_provider

    with llm_settings_override(
        provider="fallback", openai_key="sk-1", gemini_key="gm-1", anthropic_key="ant-1"
    ):
        assert select_llm_provider() is None

    with llm_settings_override(provider="gemini", openai_key="sk-1", gemini_key=""):
        assert select_llm_provider() is None

    with llm_settings_override(
        provider="auto", openai_key="", gemini_key="gm-1", anthropic_key="ant-1"
    ):
        assert select_llm_provider() == "gemini"
        assert resolve_llm_model("gemini") == "gemini-flash-lite-latest"

    with llm_settings_override(provider="auto", model="gemini-2.5-flash", gemini_key="gm-1"):
        assert resolve_llm_model("gemini") == "gemini-2.5-flash"

    with llm_settings_override(
        provider="auto", openai_key="sk-1", gemini_key="gm-1", anthropic_key="ant-1"
    ):
        assert select_llm_provider() == "openai"

    return True, "Provider precedence, fallback mode, and custom model override verified."


def test_provider_http_requests_via_mock_transport() -> tuple[bool, str]:
    """Exercise OpenAI, Gemini, and Anthropic HTTP request shapes & response parsing."""
    from app.services.llm_client import call_llm_json, call_llm_text

    seen_requests: list[tuple[str, dict[str, str], dict]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content.decode("utf-8"))
        seen_requests.append((str(request.url), dict(request.headers), body))
        host = request.url.host
        if host == "api.openai.com":
            return httpx.Response(
                200,
                json={"choices": [{"message": {"content": '```json\n{"type": "payment", "payment_amount": 200}\n```'}}]},
            )
        if host == "generativelanguage.googleapis.com":
            return httpx.Response(
                200,
                json={"candidates": [{"content": {"parts": [{"text": "Sharma ji owes ₹900."}]}}]},
            )
        return httpx.Response(
            200,
            json={"content": [{"type": "text", "text": "Rekha paid ₹200 yesterday."}]},
        )

    transport = httpx.MockTransport(handler)
    with patch("app.services.llm_client.httpx.Client", side_effect=_mock_client_factory(transport)):
        # 1. OpenAI JSON mode + markdown fence stripping
        with llm_settings_override(provider="openai", openai_key="sk-test-openai"):
            parsed = call_llm_json("Extract JSON", "200 de diye")
            assert parsed == {"type": "payment", "payment_amount": 200}

        # 2. Gemini text chat mode (key strictly in x-goog-api-key header, not URL)
        with llm_settings_override(provider="gemini", gemini_key="AIza-test-gemini"):
            reply = call_llm_text(
                "System",
                [{"role": "assistant", "content": "Hi"}, {"role": "user", "content": "Balance?"}],
            )
            assert reply == "Sharma ji owes ₹900."

        # 3. Anthropic text chat mode
        with llm_settings_override(provider="anthropic", anthropic_key="ant-test-key"):
            reply2 = call_llm_text("System", [{"role": "user", "content": "Rekha?"}])
            assert reply2 == "Rekha paid ₹200 yesterday."

    assert seen_requests[0][2]["response_format"] == {"type": "json_object"}
    assert "AIza-test-gemini" not in seen_requests[1][0]
    assert seen_requests[1][1].get("x-goog-api-key") == "AIza-test-gemini"
    assert seen_requests[1][2]["contents"][0]["role"] == "model"
    assert seen_requests[2][1].get("x-api-key") == "ant-test-key"

    return True, "OpenAI, Gemini (header key + model role), and Anthropic requests verified via MockTransport."


def test_http_errors_and_no_secret_leak_in_logs() -> tuple[bool, str]:
    """Verify HTTP 429/401 errors log provider/model/status/request_id without leaking API keys."""
    from app.services.llm_client import call_llm_json, call_llm_text

    records: list[str] = []

    class Capture(logging.Handler):
        def emit(self, record):
            records.append(self.format(record))

    llm_logger = logging.getLogger("digikhata.llm")
    cap = Capture()
    llm_logger.addHandler(cap)

    secret_gemini = "AIzaSy_DO_NOT_LOG_THIS_KEY"
    secret_openai = "sk-DO-NOT-LOG-OPENAI"

    def err_handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "generativelanguage.googleapis.com":
            return httpx.Response(
                429,
                headers={"x-request-id": "req_llm_429"},
                json={"error": {"message": f"Quota exceeded for {secret_gemini}"}},
            )
        return httpx.Response(401, json={"error": {"message": f"Invalid {secret_openai}"}})

    transport = httpx.MockTransport(err_handler)
    try:
        with patch("app.services.llm_client.httpx.Client", side_effect=_mock_client_factory(transport)):
            with llm_settings_override(provider="gemini", gemini_key=secret_gemini):
                assert call_llm_text("sys", [{"role": "user", "content": "hi"}], operation="chat") is None
            with llm_settings_override(provider="openai", openai_key=secret_openai):
                assert call_llm_json("sys", "2 kg atta", operation="extract") is None
    finally:
        llm_logger.removeHandler(cap)

    joined = "\n".join(records)
    assert "provider=gemini" in joined and "status=429" in joined and "request_id=req_llm_429" in joined, joined
    assert "provider=openai" in joined and "status=401" in joined, joined
    assert secret_gemini not in joined and secret_openai not in joined, "API key leaked into logs!"

    return True, "HTTP 429/401 logged provider, model, status, and request_id with zero secret leaks."


def test_malformed_responses_and_extractor_fallback() -> tuple[bool, str]:
    """Verify empty Gemini candidates, invalid JSON, transport errors trigger clean rule fallback."""
    from app.config import settings
    from app.db import init_db
    from app.seed import seed_if_empty
    from app.services.extractor import extract_message
    from app.services.llm_client import call_llm_json, call_llm_text

    responses = iter(
        [
            httpx.Response(200, json={"candidates": []}),
            httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "not valid json"}]}}]}),
            httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": "[1, 2, 3]"}]}}]}),
        ]
    )

    def malformed_handler(_req: httpx.Request) -> httpx.Response:
        return next(responses)

    with patch(
        "app.services.llm_client.httpx.Client",
        side_effect=_mock_client_factory(httpx.MockTransport(malformed_handler)),
    ):
        with llm_settings_override(provider="gemini", gemini_key="AIza-dummy"):
            assert call_llm_text("sys", [{"role": "user", "content": "hi"}]) is None
            assert call_llm_json("sys", "hi") is None
            assert call_llm_json("sys", "hi") is None

    def broken_transport(_req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout("timed out")

    with tempfile.TemporaryDirectory() as tmpdir:
        db_path = Path(tmpdir) / "fallback_test.db"
        orig_db = settings.database_path
        settings.database_path = db_path
        try:
            init_db(db_path)
            seed_if_empty()
            with patch("app.services.geniffy_service.get_geniffy_client", return_value=None):
                with patch(
                    "app.services.llm_client.httpx.Client",
                    side_effect=_mock_client_factory(httpx.MockTransport(broken_transport)),
                ):
                    with llm_settings_override(provider="gemini", gemini_key="AIza-dummy"):
                        ext, warn = extract_message(1, "Sharma ji: 2 kg atta 96 likh lena")
                        assert ext["extractor_mode"] == "hinglish-rules"
                        assert ext["items"][0]["line_total"] == 96.0
                        assert warn is not None
        finally:
            settings.database_path = orig_db

    return True, "Empty candidates, invalid JSON, array JSON, and ConnectTimeout fell back to rules cleanly."


def main() -> int:
    tests = [
        ("test_provider_selection_and_model_resolution", test_provider_selection_and_model_resolution),
        ("test_provider_http_requests_via_mock_transport", test_provider_http_requests_via_mock_transport),
        ("test_http_errors_and_no_secret_leak_in_logs", test_http_errors_and_no_secret_leak_in_logs),
        ("test_malformed_responses_and_extractor_fallback", test_malformed_responses_and_extractor_fallback),
    ]

    all_passed = True
    print("=" * 68)
    print("DigiKhata Shared LLM Client Test Suite")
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
