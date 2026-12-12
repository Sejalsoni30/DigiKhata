"""Application configuration loaded exclusively from environment variables."""

from __future__ import annotations

import logging
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env")

logger = logging.getLogger("digikhata.config")


def _resolve_db_path() -> Path:
    raw = os.environ.get("DATABASE_PATH", "./data/digikhata.db").strip() or "./data/digikhata.db"
    path = Path(raw)
    if not path.is_absolute():
        path = (BASE_DIR / path).resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def _load_session_secret() -> str:
    secret = os.environ.get("SESSION_SECRET", "").strip()
    if not secret or secret == "change-me-to-a-random-64-char-hex-string":
        logger.warning(
            "SESSION_SECRET not set; using an ephemeral per-process development secret."
        )
        return secrets.token_hex(32)
    return secret


class Settings:
    """Centralized backend settings."""

    def __init__(self) -> None:
        self.database_path: Path = _resolve_db_path()
        self.session_secret: str = _load_session_secret()
        self.cookie_name: str = "digikhata_session"
        self.cookie_secure: bool = os.environ.get("COOKIE_SECURE", "false").lower() == "true"
        self.session_ttl_seconds: int = int(os.environ.get("SESSION_TTL_SECONDS", str(60 * 60 * 24 * 7)))
        self.frontend_origin: str = os.environ.get("FRONTEND_ORIGIN", "http://localhost:5173").strip()

        # Geniffy API key is kept strictly server-side and never logged.
        self.geniffy_api_key: str = os.environ.get("GENIFFY_API_KEY", "").strip()

        # Optional LLM configuration
        self.llm_provider: str = os.environ.get("LLM_PROVIDER", "auto").strip().lower()
        self.llm_model: str = os.environ.get("LLM_MODEL", "").strip()
        self.openai_api_key: str = os.environ.get("OPENAI_API_KEY", "").strip()
        self.gemini_api_key: str = os.environ.get("GEMINI_API_KEY", "").strip()
        self.anthropic_api_key: str = os.environ.get("ANTHROPIC_API_KEY", "").strip()


settings = Settings()
