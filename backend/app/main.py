"""FastAPI application entrypoint for DigiKhata."""

from __future__ import annotations

if __name__ == "__main__" and (__package__ is None or __package__ == ""):
    import subprocess
    import sys
    from pathlib import Path

    _root = Path(__file__).resolve().parents[2]
    _backend_dir = _root / "backend"
    _venv_py = _root / ".venv" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
    _py = str(_venv_py) if _venv_py.exists() else sys.executable
    raise SystemExit(
        subprocess.call(
            [
                _py,
                "-m",
                "uvicorn",
                "app.main:app",
                "--app-dir",
                str(_backend_dir),
                "--reload",
                "--reload-dir",
                str(_backend_dir),
                "--host",
                "127.0.0.1",
                "--port",
                "8000",
            ]
        )
    )

import logging
import os
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .db import init_db
from .routers import auth_router, chat_router, intake_router, ledger_router, memory_router
from .seed import seed_if_empty

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger("digikhata.app")


_bootstrapped_dbs: set[str] = set()
_bootstrap_lock = threading.Lock()


def _ensure_db_ready() -> None:
    db_key = str(settings.database_path)
    if db_key in _bootstrapped_dbs:
        return
    with _bootstrap_lock:
        if db_key not in _bootstrapped_dbs:
            init_db()
            seed_if_empty()
            _bootstrapped_dbs.add(db_key)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _ensure_db_ready()
    yield


def _allowed_origins() -> list[str]:
    origins = [settings.frontend_origin, "http://127.0.0.1:5173", "http://localhost:5173"]
    for env_key in ("VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        host = os.environ.get(env_key, "").strip()
        if host:
            origins.append(f"https://{host}")
    return list(dict.fromkeys(origins))


app = FastAPI(
    title="DigiKhata API",
    description="Digital Khata for Neighbourhood Retail with SQLite Ledger + Geniffy Memory",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def ensure_db_middleware(request: Request, call_next):
    _ensure_db_ready()
    return await call_next(request)


@app.exception_handler(Exception)
async def safe_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    """Ensure unhandled exceptions never leak stack traces or keys to clients."""
    logger.error("Unhandled server error: %s", type(exc).__name__)
    return JSONResponse(
        status_code=500,
        content={"detail": "An unexpected server error occurred. Please try again."},
    )


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(auth_router.router)
app.include_router(ledger_router.router)
app.include_router(intake_router.router)
app.include_router(chat_router.router)
app.include_router(memory_router.router)
