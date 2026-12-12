"""Authentication endpoints using hashed passwords and signed HTTP-only cookies."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Response, status

from ..auth import (
    AuthenticatedShopkeeper,
    clear_session_cookie,
    get_current_user,
    set_session_cookie,
    verify_password,
)
from ..db import get_db
from ..schemas import LoginRequest, ShopkeeperOut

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


@router.post("/logout")
def logout(response: Response) -> dict[str, bool]:
    """Clear the session cookie."""
    clear_session_cookie(response)
    return {"ok": True}


@router.get("/me", response_model=ShopkeeperOut)
def me(user: AuthenticatedShopkeeper = Depends(get_current_user)) -> ShopkeeperOut:
    """Return the authenticated shopkeeper from the session cookie."""
    return ShopkeeperOut(
        id=user.id,
        email=user.email,
        name=user.name,
        shop_name=user.shop_name,
    )
