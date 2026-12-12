"""Ledger, dashboard, customer history, payment, adjustment, and reminder endpoints."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends

from ..auth import AuthenticatedShopkeeper, get_current_user
from ..schemas import AdjustmentCreateRequest, CustomerCreateRequest, PaymentCreateRequest
from ..services.geniffy_service import EMPTY_BRIEFING_FALLBACK, recall_briefing, remember_user_message
from ..services.ledger_service import (
    build_payment_reminder,
    create_customer,
    get_customer_detail,
    get_dashboard,
    list_customers_with_balances,
    record_adjustment,
    record_payment,
)

router = APIRouter(prefix="/api", tags=["ledger"])


@router.get("/dashboard")
def dashboard(user: AuthenticatedShopkeeper = Depends(get_current_user)) -> dict[str, Any]:
    """Return total outstanding, sorted customer dues, and today's orders."""
    return get_dashboard(user.id)


@router.get("/customers")
def list_customers(user: AuthenticatedShopkeeper = Depends(get_current_user)) -> dict[str, Any]:
    """List all customers sorted by balance descending."""
    return {"customers": list_customers_with_balances(user.id)}


@router.post("/customers")
def add_customer(
    body: CustomerCreateRequest,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Create a new customer in SQLite and record shopkeeper note in Geniffy."""
    customer = create_customer(
        shopkeeper_id=user.id,
        name=body.name,
        phone=body.phone,
        aliases=body.aliases,
        notes=body.notes,
    )
    note_parts = [f"Added customer {customer['name']}"]
    if customer["aliases"]:
        note_parts.append(f"also called {', '.join(customer['aliases'])}")
    if customer["notes"]:
        note_parts.append(f"note: {customer['notes']}")
    mem_res = remember_user_message(
        user.id,
        ". ".join(note_parts),
        title=f"Customer profile: {customer['name']}",
        labels={"channel": "customer_profile"},
    )
    return {
        "customer": customer,
        "memory_warning": mem_res.error if not mem_res.ok else None,
    }


@router.get("/customers/{customer_id}")
def customer_detail(
    customer_id: int,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Return full purchase history and immutable ledger timeline for one customer."""
    return get_customer_detail(user.id, customer_id)


@router.post("/customers/{customer_id}/payment")
def add_customer_payment(
    customer_id: int,
    body: PaymentCreateRequest,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Record a payment credit entry for a customer."""
    res = record_payment(user.id, customer_id, body.amount, body.note)
    detail = get_customer_detail(user.id, customer_id)
    cust_name = detail["customer"]["name"]
    mem_res = remember_user_message(
        user.id,
        f"{cust_name} paid ₹{body.amount:.2f} ({body.note}).",
        title=f"Payment from {cust_name}",
        labels={"channel": "payment"},
    )
    return {
        "payment": res,
        "memory_warning": mem_res.error if not mem_res.ok else None,
    }


@router.post("/customers/{customer_id}/adjustment")
def add_customer_adjustment(
    customer_id: int,
    body: AdjustmentCreateRequest,
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Append an immutable ledger adjustment entry (never overwrites history)."""
    res = record_adjustment(
        user.id, customer_id, body.direction, body.amount, body.reason
    )
    return {"adjustment": res}


@router.get("/customers/{customer_id}/reminder")
def payment_reminder(
    customer_id: int,
    lang: str = "hi",
    user: AuthenticatedShopkeeper = Depends(get_current_user),
) -> dict[str, Any]:
    """Generate a polite, editable payment-reminder draft grounded in SQLite balance + Geniffy context."""
    detail = get_customer_detail(user.id, customer_id)
    cust_name = detail["customer"]["name"]
    briefing_res = recall_briefing(user.id, f"Payment preference or tone for {cust_name}")
    hint = ""
    if briefing_res.ok and briefing_res.data and briefing_res.data != EMPTY_BRIEFING_FALLBACK:
        hint = str(briefing_res.data)
    reminder = build_payment_reminder(
        user.id,
        user.shop_name,
        customer_id,
        memory_context=hint,
        lang=lang,
    )
    reminder["memory_warning"] = briefing_res.error if not briefing_res.ok else None
    return reminder
