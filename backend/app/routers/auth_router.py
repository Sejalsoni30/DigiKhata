"""Authentication endpoints using hashed passwords and signed HTTP-only cookies."""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import secrets
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from ..auth import (
    AuthenticatedShopkeeper,
    clear_session_cookie,
    get_current_user,
    get_optional_current_user,
    hash_password,
    set_session_cookie,
    verify_password,
)
from ..config import settings
from ..db import get_db
from ..schemas import FirebaseAuthOut, FirebaseAuthRequest, LoginRequest, ShopkeeperOut

logger = logging.getLogger("digikhata.auth")

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=ShopkeeperOut)
def login(body: LoginRequest, response: Response) -> ShopkeeperOut:
    """Authenticate shopkeeper by email+password and set signed HTTP-only session cookie."""
    email = body.email.strip().lower()
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, email, name, shop_name, password_hash FROM shopkeepers WHERE LOWER(email) = ?",
            (email,),
        ).fetchone()

    if row is None or not verify_password(body.password, str(row["password_hash"])):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    user_id = int(row["id"])
    set_session_cookie(response, user_id)
    return ShopkeeperOut(
        id=user_id,
        email=str(row["email"]),
        name=str(row["name"]),
        shop_name=str(row["shop_name"]),
    )


def _verify_firebase_token(id_token: str) -> dict[str, Any]:
    """Verify a Firebase Auth ID token using Google's public certificates."""
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token as google_id_token

    audience = settings.firebase_project_id or None
    claims = google_id_token.verify_firebase_token(
        id_token,
        google_requests.Request(),
        audience=audience,
    )
    if not isinstance(claims, dict):
        raise ValueError("Invalid token claims payload.")
    return claims


@router.post("/firebase", response_model=FirebaseAuthOut)
def login_with_firebase(
    body: FirebaseAuthRequest, response: Response
) -> FirebaseAuthOut:
    """Exchange a verified Firebase ID token (Google or Email/Password) for a signed session cookie."""
    try:
        claims = _verify_firebase_token(body.id_token)
    except Exception as exc:
        logger.warning("Firebase ID token verification failed: %s", exc.__class__.__name__)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Could not verify Google / Firebase sign-in token. Please try signing in again.",
        ) from exc

    uid = str(claims.get("user_id") or claims.get("sub") or "").strip()
    email = str(claims.get("email") or "").strip().lower()
    email_verified = bool(claims.get("email_verified", False))
    display_name = str(claims.get("name") or "").strip()

    if not uid or not email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Firebase account must include an email address.",
        )

    fallback_name = display_name or email.split("@", 1)[0].replace(".", " ").title()
    requested_shop = (body.shop_name or "").strip()
    now_iso = datetime.now(timezone.utc).isoformat()
    is_new_user = False

    with get_db() as conn:
        row = conn.execute(
            "SELECT id, email, name, shop_name, firebase_uid FROM shopkeepers WHERE firebase_uid = ?",
            (uid,),
        ).fetchone()

        if row is None:
            existing_by_email = conn.execute(
                "SELECT id, email, name, shop_name, firebase_uid FROM shopkeepers WHERE LOWER(email) = ?",
                (email,),
            ).fetchone()

            if existing_by_email is not None:
                existing_uid = existing_by_email["firebase_uid"]
                if existing_uid and existing_uid != uid:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail="This email is linked to another Firebase sign-in account.",
                    )
                if not existing_uid and not email_verified:
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Please verify your email address or sign in with Google to link this existing shop.",
                    )
                conn.execute(
                    "UPDATE shopkeepers SET firebase_uid = ?, name = ? WHERE id = ?",
                    (uid, fallback_name or str(existing_by_email["name"]), int(existing_by_email["id"])),
                )
                row = conn.execute(
                    "SELECT id, email, name, shop_name, firebase_uid FROM shopkeepers WHERE id = ?",
                    (int(existing_by_email["id"]),),
                ).fetchone()
            else:
                shop_name = requested_shop or f"{fallback_name}'s Khata"
                placeholder_hash = hash_password(secrets.token_urlsafe(32))
                cur = conn.execute(
                    """
                    INSERT INTO shopkeepers (email, name, shop_name, password_hash, firebase_uid, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (email, fallback_name, shop_name, placeholder_hash, uid, now_iso),
                )
                is_new_user = True
                row = conn.execute(
                    "SELECT id, email, name, shop_name, firebase_uid FROM shopkeepers WHERE id = ?",
                    (int(cur.lastrowid),),
                ).fetchone()

    user_id = int(row["id"])
    set_session_cookie(response, user_id)
    return FirebaseAuthOut(
        id=user_id,
        email=str(row["email"]),
        name=str(row["name"]),
        shop_name=str(row["shop_name"]),
        auth_provider="firebase",
        is_new_user=is_new_user,
    )


@router.post("/logout")
def logout(response: Response) -> dict[str, bool]:
    """Clear the session cookie."""
    clear_session_cookie(response)
    return {"ok": True}


@router.get("/session")
def session_status(request: Request) -> dict[str, object]:
    """Non-erroring session probe for public frontend pages (returns 200 even when logged out)."""
    user = get_optional_current_user(request)
    if user is None:
        return {"authenticated": False, "user": None}
    return {
        "authenticated": True,
        "user": ShopkeeperOut(
            id=user.id,
            email=user.email,
            name=user.name,
            shop_name=user.shop_name,
        ),
    }


@router.get("/me", response_model=ShopkeeperOut)
def me(user: AuthenticatedShopkeeper = Depends(get_current_user)) -> ShopkeeperOut:
    """Return the authenticated shopkeeper from the session cookie."""
    return ShopkeeperOut(
        id=user.id,
        email=user.email,
        name=user.name,
        shop_name=user.shop_name,
    )
