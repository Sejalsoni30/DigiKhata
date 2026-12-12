"""Password hashing and signed HTTP-only session cookie authentication."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from dataclasses import dataclass
from typing import Optional

from fastapi import HTTPException, Request, Response, status

from .config import settings
from .db import get_db


@dataclass
class AuthenticatedShopkeeper:
    """Authenticated shopkeeper derived exclusively from the signed session cookie."""

    id: int
    email: str
    name: str
    shop_name: str


def hash_password(password: str) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 with a random 16-byte salt."""
    salt = secrets.token_bytes(16)
    iterations = 260_000
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against a stored PBKDF2-HMAC-SHA256 hash."""
    try:
        algo, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except (ValueError, TypeError):
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(actual, expected)


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_session_token(user_id: int) -> str:
    """Create an HMAC-SHA256 signed session token containing user_id and expiry."""
    payload = {
        "uid": int(user_id),
        "exp": int(time.time()) + settings.session_ttl_seconds,
    }
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    sig = hmac.new(
        settings.session_secret.encode("utf-8"),
        payload_b64.encode("ascii"),
        hashlib.sha256,
    ).digest()
    return f"{payload_b64}.{_b64url_encode(sig)}"


def verify_session_token(token: str) -> Optional[int]:
    """Verify session signature and expiration, returning user_id if valid."""
    if not token or "." not in token:
        return None
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            settings.session_secret.encode("utf-8"),
            payload_b64.encode("ascii"),
            hashlib.sha256,
        ).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        uid = int(payload["uid"])
        return uid if uid > 0 else None
    except Exception:
        return None


def set_session_cookie(response: Response, user_id: int) -> None:
    """Attach the signed HTTP-only session cookie to an HTTP response."""
    token = create_session_token(user_id)
    response.set_cookie(
        key=settings.cookie_name,
        value=token,
        max_age=settings.session_ttl_seconds,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )


def clear_session_cookie(response: Response) -> None:
    """Clear the session cookie on logout."""
    response.delete_cookie(key=settings.cookie_name, path="/")


def get_optional_current_user(request: Request) -> Optional[AuthenticatedShopkeeper]:
    """Return authenticated shopkeeper from signed session cookie, or None if unauthenticated."""
    token = request.cookies.get(settings.cookie_name)
    user_id = verify_session_token(token or "")
    if user_id is None:
        return None

    with get_db() as conn:
        row = conn.execute(
            "SELECT id, email, name, shop_name FROM shopkeepers WHERE id = ?",
            (user_id,),
        ).fetchone()
    if row is None:
        return None
    return AuthenticatedShopkeeper(
        id=int(row["id"]),
        email=str(row["email"]),
        name=str(row["name"]),
        shop_name=str(row["shop_name"]),
    )


def get_current_user(request: Request) -> AuthenticatedShopkeeper:
    """Resolve authenticated shopkeeper strictly from the signed session cookie.

    Never reads user_id or space identifiers from request body, query params, or headers.
    """
    user = get_optional_current_user(request)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
        )
    return user
