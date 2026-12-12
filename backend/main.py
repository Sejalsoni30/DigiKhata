"""ASGI entrypoint for Vercel Services (`entrypoint: main:app` in backend/)."""

from app.main import app

__all__ = ["app"]
