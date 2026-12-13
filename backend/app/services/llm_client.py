"""Shared multi-provider LLM client (OpenAI / Gemini / Anthropic) for DigiKhata.

Centralizes provider selection, HTTP transport, safe response parsing, and
structured error logging without ever leaking API keys or raw payloads.
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Optional

import httpx

from ..config import settings

logger = logging.getLogger("digikhata.llm")

DEFAULT_MODELS = {
    "openai": "gpt-4o-mini",
    "gemini": "gemini-flash-lite-latest",
    "anthropic": "claude-3-5-haiku-latest",
}


def select_llm_provider() -> Optional[str]:
    """Resolve the active LLM provider from settings, or None to use deterministic fallbacks."""
    pref = settings.llm_provider
    if pref == "fallback":
        return None
    key_map = {
        "openai": settings.openai_api_key,
        "gemini": settings.gemini_api_key,
        "anthropic": settings.anthropic_api_key,
    }
    if pref in key_map:
        return pref if key_map[pref] else None
    for candidate in ("openai", "gemini", "anthropic"):
        if key_map[candidate]:
            return candidate
    return None


def resolve_llm_model(provider: str) -> str:
    """Return configured model override or the default model for a given provider."""
    return settings.llm_model or DEFAULT_MODELS[provider]


def _extract_provider_text(provider: str, payload: Any) -> Optional[str]:
    """Safely extract text content from an OpenAI, Anthropic, or Gemini JSON response."""
    if not isinstance(payload, dict):
        raise ValueError("Provider response JSON must be an object.")

    if provider == "openai":
        choices = payload.get("choices") or []
        content = choices[0]["message"].get("content")
        text = str(content or "").strip()
        return text or None

    if provider == "anthropic":
        blocks = payload.get("content") or []
        text = "".join(
            str(b.get("text", ""))
            for b in blocks
            if isinstance(b, dict) and b.get("type") == "text"
        ).strip()
        return text or None

    # gemini
    candidates = payload.get("candidates") or []
    parts = candidates[0].get("content", {}).get("parts") or []
    text = "".join(
        str(p.get("text", "")) for p in parts if isinstance(p, dict) and "text" in p
    ).strip()
    return text or None


def call_llm_text(
    system_prompt: str,
    messages: list[dict[str, str]],
    *,
    temperature: float = 0.2,
    max_tokens: int = 900,
    timeout: float = 25.0,
    json_mode: bool = False,
    operation: str = "chat",
) -> Optional[str]:
    """Call the configured LLM provider and return response text, or None on error/unavailable."""
    provider = select_llm_provider()
    if provider is None:
        return None

    model = resolve_llm_model(provider)
    try:
        with httpx.Client(timeout=timeout) as http:
            if provider == "openai":
                body: dict[str, Any] = {
                    "model": model,
                    "temperature": temperature,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        *messages,
                    ],
                }
                if json_mode:
                    body["response_format"] = {"type": "json_object"}
                resp = http.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.openai_api_key}"},
                    json=body,
                )
            elif provider == "anthropic":
                resp = http.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "x-api-key": settings.anthropic_api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json={
                        "model": model,
                        "max_tokens": max_tokens,
                        "temperature": temperature,
                        "system": system_prompt,
                        "messages": messages,
                    },
                )
            else:
                gen_cfg: dict[str, Any] = {"temperature": temperature}
                if json_mode:
                    gen_cfg["responseMimeType"] = "application/json"
                contents = [
                    {
                        "role": "model" if m.get("role") == "assistant" else "user",
                        "parts": [{"text": m.get("content", "")}],
                    }
                    for m in messages
                ]
                resp = http.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                    headers={"x-goog-api-key": settings.gemini_api_key},
                    json={
                        "systemInstruction": {"parts": [{"text": system_prompt}]},
                        "contents": contents,
                        "generationConfig": gen_cfg,
                    },
                )

            resp.raise_for_status()
            text = _extract_provider_text(provider, resp.json())
            if text is None:
                logger.warning(
                    "LLM %s returned empty content | provider=%s model=%s",
                    operation,
                    provider,
                    model,
                )
            return text
    except httpx.HTTPStatusError as exc:
        req_id = (
            exc.response.headers.get("x-request-id")
            or exc.response.headers.get("x-amzn-requestid")
            or "-"
        )
        logger.warning(
            "LLM %s HTTP error | provider=%s model=%s status=%s request_id=%s",
            operation,
            provider,
            model,
            exc.response.status_code,
            req_id,
        )
        return None
    except httpx.RequestError as exc:
        logger.warning(
            "LLM %s transport error | provider=%s model=%s type=%s",
            operation,
            provider,
            model,
            type(exc).__name__,
        )
        return None
    except (KeyError, IndexError, TypeError, ValueError, json.JSONDecodeError) as exc:
        logger.warning(
            "LLM %s malformed response | provider=%s model=%s type=%s",
            operation,
            provider,
            model,
            type(exc).__name__,
        )
        return None
    except Exception as exc:
        logger.warning(
            "LLM %s unexpected error | provider=%s model=%s type=%s",
            operation,
            provider,
            model,
            type(exc).__name__,
        )
        return None


def call_llm_json(
    system_prompt: str,
    user_prompt: str,
    *,
    temperature: float = 0.1,
    timeout: float = 20.0,
    operation: str = "extract",
) -> Optional[dict[str, Any]]:
    """Invoke the active LLM in JSON mode and parse a dictionary payload safely."""
    raw = call_llm_text(
        system_prompt,
        [{"role": "user", "content": user_prompt}],
        temperature=temperature,
        max_tokens=800,
        timeout=timeout,
        json_mode=True,
        operation=operation,
    )
    if not raw:
        return None

    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*|\s*```$", "", cleaned, flags=re.DOTALL)
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        logger.warning("LLM %s invalid JSON output | type=%s", operation, type(exc).__name__)
        return None
    if not isinstance(parsed, dict):
        logger.warning("LLM %s returned non-object JSON | type=%s", operation, type(parsed).__name__)
        return None
    return parsed
