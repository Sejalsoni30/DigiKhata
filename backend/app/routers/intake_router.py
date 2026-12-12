"""Message intake, extraction, confirmation loop, and sample messages endpoints."""

from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from ..auth import AuthenticatedShopkeeper, get_current_user
from ..db import get_db
from ..schemas import ConfirmMessageRequest, ExtractMessageRequest
from ..seed import get_samples_for_shopkeeper
from . import auth_router  # noqa: F401
from ..services.extractor import extract_message
from ..services.geniffy_service import remember_user_message
from ..services.ledger_service import record_confirmed_message, utc_now_iso

router = APIRouter(prefix="/api/messages", tags=["messages"])


@router.get("/samples")
def list_samples(user: AuthenticatedShopkeeper = Depends(get_current_user)) -> dict[str, Any]:
    """Return synthetic WhatsApp/SMS sample messages and any pending intake cards."""
    with get_db() as conn:
        pending_rows = conn.execute(
            """
            SELECT id, raw_text, channel, extracted_json, created_at
            FROM intake_messages
            WHERE shopkeeper_id = ? AND status = 'pending'
            ORDER BY id DESC
            LIMIT 25
            """,
            (user.id,),
        ).fetchall()

    pending = []
    for r in pending_rows:
        try:
            ext = json.loads(r["extracted_json"] or "{}")
        except json.JSONDecodeError:
            ext = {}
        pending.append(
            {
                "intake_id": int(r["id"]),
                "raw_text": str(r["raw_text"]),
                "channel": str(r["channel"]),
                "created_at": str(r["created_at"]),
                "extraction": ext,
            }
        )

    return {
        "samples": get_samples_for_shopkeeper(user.email),
        "pending": pending,
    }


@router.post("/extract")
def extract_incoming_message(
    body: ExtractMessageRequest,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Extract structured order/payment/query JSON from a pasted WhatsApp/SMS message.

    Nothing hits the SQLite ledger here; returns a confirmation card payload.
    """
    raw_text = body.message.strip()
    if not raw_text:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    extraction, memory_warning = extract_message(user.id, raw_text)
    now_iso = utc_now_iso()

    with get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO intake_messages (
                shopkeeper_id, customer_id, raw_text, channel, extracted_json, status, created_at
            )
            VALUES (?, ?, ?, ?, ?, 'pending', ?)
            """,
            (
                user.id,
                extraction.get("matched_customer_id"),
                raw_text,
                body.channel,
                json.dumps(extraction),
                now_iso,
            ),
        )
        intake_id = int(cur.lastrowid)

    return {
        "intake_id": intake_id,
        "extraction": extraction,
        "memory_warning": memory_warning,
    }


@router.post("/confirm")
def confirm_message(
    body: ConfirmMessageRequest,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Commit a shopkeeper-confirmed extraction to SQLite and remember user message in Geniffy."""
    items_dicts = [it.model_dump() for it in body.items]
    ledger_result = record_confirmed_message(
        shopkeeper_id=user.id,
        customer_id=body.customer_id,
        new_customer_name=body.new_customer_name,
        new_customer_phone=body.new_customer_phone,
        msg_type=body.type,
        credit_or_paid=body.credit_or_paid,
        items=items_dicts,
        payment_amount=body.payment_amount,
        raw_text=body.raw_text,
        note=body.note,
        intake_id=body.intake_id,
    )

    cust_label = ledger_result.get("customer_name") or ""
    if cust_label and cust_label.lower() not in body.raw_text.lower():
        memory_text = f"Message for customer {cust_label}: {body.raw_text}"
    else:
        memory_text = body.raw_text

    mem_res = remember_user_message(
        user.id,
        memory_text,
        title=f"Customer message ({cust_label or 'general'})",
        labels={"channel": "message_intake"},
    )

    return {
        "confirmed": True,
        "ledger": ledger_result,
        "memory_saved": mem_res.ok,
        "memory_warning": mem_res.error if not mem_res.ok else None,
    }


@router.post("/{intake_id}/dismiss")
def dismiss_intake(
    intake_id: int,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, bool]:
    """Dismiss a pending confirmation card without writing to the ledger."""
    with get_db() as conn:
        cur = conn.execute(
            "UPDATE intake_messages SET status = 'dismissed' WHERE id = ? AND shopkeeper_id = ?",
            (intake_id, user.id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Pending message not found.")
    return {"ok": True}
