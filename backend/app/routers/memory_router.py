"""Memory inspection, correction, and Forget Me endpoints."""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from ..auth import AuthenticatedShopkeeper, get_current_user
from ..schemas import CorrectMemoryRequest, ForgetSpaceRequest
from ..seed import reseed_shopkeeper_data
from ..services.geniffy_service import (
    EMPTY_BRIEFING_FALLBACK,
    correct_memory,
    forget_user_space,
    list_memories,
    recall_briefing,
    recall_context,
    search_memories,
    space_name_for_user,
)
from ..services.ledger_service import wipe_shopkeeper_ledger_data

router = APIRouter(prefix="/api/memory", tags=["memory"])


@router.get("")
def get_memories_view(
    q: Optional[str] = Query(default=None, max_length=2000),
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """'What do you remember?' view powered by context()/search() and memories.list().

    The Geniffy space is ALWAYS derived strictly from the authenticated session user.id.
    """
    space = space_name_for_user(user.id)
    query = (q or "").strip()
    warnings: list[str] = []

    if query:
        search_res = search_memories(user.id, query, limit=25)
        ctx_res = recall_context(user.id, query, limit=12)
        if not search_res.ok and search_res.error:
            warnings.append(search_res.error)
        if not ctx_res.ok and ctx_res.error and ctx_res.error not in warnings:
            warnings.append(ctx_res.error)

        ctx_data = ctx_res.data if isinstance(ctx_res.data, dict) else {}
        return {
            "space": space,
            "query": query,
            "context_summary": ctx_data.get("context") or EMPTY_BRIEFING_FALLBACK,
            "context_empty": bool(ctx_data.get("empty", True)),
            "memories": search_res.data if isinstance(search_res.data, list) else [],
            "briefing": None,
            "memory_available": search_res.ok or ctx_res.ok,
            "memory_warning": warnings[0] if warnings else None,
        }

    list_res = list_memories(user.id, limit=50)
    briefing_res = recall_briefing(
        user.id, "customer habits, aliases, preferences, and khata reminders"
    )
    if not list_res.ok and list_res.error:
        warnings.append(list_res.error)
    if not briefing_res.ok and briefing_res.error and briefing_res.error not in warnings:
        warnings.append(briefing_res.error)

    list_data = list_res.data if isinstance(list_res.data, dict) else {}
    return {
        "space": space,
        "query": "",
        "context_summary": None,
        "context_empty": False,
        "memories": list_data.get("memories", []),
        "total": list_data.get("total", 0),
        "counts": list_data.get("counts", {}),
        "briefing": str(briefing_res.data or EMPTY_BRIEFING_FALLBACK),
        "memory_available": list_res.ok,
        "memory_warning": warnings[0] if warnings else None,
    }


@router.post("/correct")
def correct_a_memory(
    body: CorrectMemoryRequest,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Correct a wrong memory in the shopkeeper's isolated Geniffy space."""
    res = correct_memory(user.id, body.memory_id, body.corrected_text)
    if not res.ok:
        raise HTTPException(status_code=502, detail=res.error or "Could not correct memory right now.")
    return {
        "ok": True,
        "space": space_name_for_user(user.id),
        "memory_id": body.memory_id,
        "result": res.data,
    }


@router.post("/forget")
def forget_me(
    body: ForgetSpaceRequest,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Erase the shopkeeper's Geniffy space AND clear their local SQLite khata data."""
    if body.confirmation.strip().upper() not in ("FORGET", "DELETE", "FORGET ME"):
        raise HTTPException(
            status_code=400,
            detail="Please type FORGET to confirm erasing all memory and local khata data.",
        )

    space = space_name_for_user(user.id)
    mem_res = forget_user_space(user.id)
    deleted_counts = wipe_shopkeeper_ledger_data(user.id)

    return {
        "ok": True,
        "space": space,
        "geniffy_cleared": mem_res.ok,
        "memory_warning": mem_res.error if not mem_res.ok else None,
        "sqlite_deleted": deleted_counts,
    }


@router.post("/reseed")
def reseed_demo(
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Restore synthetic demo customers and orders if the shopkeeper's khata is empty."""
    reseeded = reseed_shopkeeper_data(user.id, user.email)
    return {"ok": True, "reseeded": reseeded}
