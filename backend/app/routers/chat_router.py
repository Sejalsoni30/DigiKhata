"""Grounded assistant chat endpoint."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from ..auth import AuthenticatedShopkeeper, get_current_user
from ..schemas import ChatTurnRequest
from ..services.assistant import get_chat_history, run_chat_turn

router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.get("")
def chat_history(user: AuthenticatedShopkeeper = Depends(get_current_user)) -> dict[str, Any]:
    """Fetch persisted assistant chat history for the authenticated shopkeeper."""
    return {"history": get_chat_history(user.id)}


@router.post("")
def chat_turn(
    body: ChatTurnRequest,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Answer a shopkeeper question following Recall -> Respond -> Remember."""
    return run_chat_turn(user.id, user.shop_name, body.message, lang=body.lang)
