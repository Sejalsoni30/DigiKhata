"""SQLite ledger service: single source of truth for customers, orders, balances, and adjustments."""

from __future__ import annotations

import json
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import HTTPException, status

from ..db import compute_customer_balance, get_db

IST = timezone(timedelta(hours=5, minutes=30))


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def mask_phone(raw_phone: Optional[str]) -> str:
    """Mask phone numbers so full digits are never stored or displayed."""
    if not raw_phone:
        return ""
    cleaned = raw_phone.strip()
    if "••••" in cleaned:
        return cleaned
    digits = re.sub(r"\D", "", cleaned)
    if not digits:
        return ""
    if len(digits) <= 4:
        return "••••" + digits
    last4 = digits[-4:]
    if len(digits) >= 10:
        local10 = digits[-10:]
        prefix = local10[:2]
        return f"+91 {prefix}••••{last4}"
    return f"••••{last4}"


def _ist_date_str(iso_ts: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_ts.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(IST).date().isoformat()
    except Exception:
        return iso_ts[:10]


def _days_ago(iso_ts: Optional[str]) -> Optional[int]:
    if not iso_ts:
        return None
    try:
        dt = datetime.fromisoformat(iso_ts.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        delta = datetime.now(timezone.utc) - dt
        return max(0, delta.days)
    except Exception:
        return None


def list_customers_with_balances(shopkeeper_id: int) -> list[dict[str, Any]]:
    """Return all customers for a shopkeeper with balances computed from ledger_entries."""
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT
                c.id,
                c.name,
                c.aliases_json,
                c.phone_masked,
                c.notes,
                c.created_at,
                COALESCE(SUM(CASE WHEN le.direction = 'debit' THEN le.amount ELSE 0 END), 0.0) AS total_debits,
                COALESCE(SUM(CASE WHEN le.direction = 'credit' THEN le.amount ELSE 0 END), 0.0) AS total_credits,
                COALESCE(SUM(CASE WHEN le.direction = 'debit' THEN le.amount ELSE -le.amount END), 0.0) AS balance,
                MAX(CASE WHEN le.direction = 'debit' THEN le.created_at END) AS last_debit_at,
                MAX(CASE WHEN le.entry_type = 'payment_credit' THEN le.created_at END) AS last_payment_at,
                MAX(le.created_at) AS last_activity_at
            FROM customers c
            LEFT JOIN ledger_entries le
                ON le.customer_id = c.id AND le.shopkeeper_id = c.shopkeeper_id
            WHERE c.shopkeeper_id = ?
            GROUP BY c.id
            ORDER BY balance DESC, last_activity_at DESC, c.name ASC
            """,
            (shopkeeper_id,),
        ).fetchall()

    results: list[dict[str, Any]] = []
    for r in rows:
        try:
            aliases = json.loads(r["aliases_json"] or "[]")
        except json.JSONDecodeError:
            aliases = []
        last_payment = r["last_payment_at"]
        last_debit = r["last_debit_at"]
        balance = round(float(r["balance"]), 2)
        days_since_payment = _days_ago(last_payment) if last_payment else (_days_ago(last_debit) if balance > 0 else None)
        results.append(
            {
                "id": int(r["id"]),
                "name": str(r["name"]),
                "aliases": aliases,
                "phone_masked": str(r["phone_masked"] or ""),
                "notes": str(r["notes"] or ""),
                "balance": balance,
                "total_debits": round(float(r["total_debits"]), 2),
                "total_credits": round(float(r["total_credits"]), 2),
                "last_debit_at": last_debit,
                "last_payment_at": last_payment,
                "last_activity_at": r["last_activity_at"],
                "days_since_last_payment": days_since_payment,
            }
        )
    return results


def get_dashboard(shopkeeper_id: int) -> dict[str, Any]:
    """Build shopkeeper dashboard totals, sorted balances, and today's orders."""
    customers = list_customers_with_balances(shopkeeper_id)
    today_ist = datetime.now(IST).date().isoformat()

    total_outstanding = round(sum(c["balance"] for c in customers if c["balance"] > 0), 2)
    customers_with_dues = sum(1 for c in customers if c["balance"] > 0)
    overdue_14d_count = sum(
        1
        for c in customers
        if c["balance"] > 0
        and c["days_since_last_payment"] is not None
        and c["days_since_last_payment"] >= 14
    )

    with get_db() as conn:
        order_rows = conn.execute(
            """
            SELECT o.id, o.customer_id, c.name AS customer_name, o.order_type,
                   o.raw_message, o.total_amount, o.paid_amount, o.status, o.created_at
            FROM orders o
            JOIN customers c ON c.id = o.customer_id
            WHERE o.shopkeeper_id = ? AND o.status = 'confirmed'
            ORDER BY o.created_at DESC, o.id DESC
            LIMIT 60
            """,
            (shopkeeper_id,),
        ).fetchall()

        order_ids = [int(r["id"]) for r in order_rows]
        items_by_order: dict[int, list[dict[str, Any]]] = {}
        if order_ids:
            placeholders = ",".join("?" for _ in order_ids)
            item_rows = conn.execute(
                f"""
                SELECT order_id, item_name, qty, unit, unit_price, line_total
                FROM order_items
                WHERE order_id IN ({placeholders})
                ORDER BY id ASC
                """,
                order_ids,
            ).fetchall()
            for ir in item_rows:
                items_by_order.setdefault(int(ir["order_id"]), []).append(
                    {
                        "item_name": str(ir["item_name"]),
                        "qty": float(ir["qty"]),
                        "unit": str(ir["unit"]),
                        "unit_price": round(float(ir["unit_price"]), 2),
                        "line_total": round(float(ir["line_total"]), 2),
                    }
                )

        ledger_rows = conn.execute(
            """
            SELECT entry_type, direction, amount, created_at
            FROM ledger_entries
            WHERE shopkeeper_id = ?
            ORDER BY created_at DESC
            LIMIT 200
            """,
            (shopkeeper_id,),
        ).fetchall()

        pending_intake = conn.execute(
            "SELECT COUNT(*) AS cnt FROM intake_messages WHERE shopkeeper_id = ? AND status = 'pending'",
            (shopkeeper_id,),
        ).fetchone()["cnt"]

    today_orders = []
    for r in order_rows:
        if _ist_date_str(str(r["created_at"])) == today_ist and r["order_type"] in (
            "credit_order",
            "paid_order",
        ):
            oid = int(r["id"])
            today_orders.append(
                {
                    "id": oid,
                    "customer_id": int(r["customer_id"]),
                    "customer_name": str(r["customer_name"]),
                    "order_type": str(r["order_type"]),
                    "raw_message": str(r["raw_message"]),
                    "total_amount": round(float(r["total_amount"]), 2),
                    "paid_amount": round(float(r["paid_amount"]), 2),
                    "created_at": str(r["created_at"]),
                    "items": items_by_order.get(oid, []),
                }
            )

    today_collections = round(
        sum(
            float(lr["amount"])
            for lr in ledger_rows
            if _ist_date_str(str(lr["created_at"])) == today_ist
            and lr["entry_type"] == "payment_credit"
        ),
        2,
    )
    today_orders_value = round(sum(o["total_amount"] for o in today_orders), 2)

    return {
        "summary": {
            "total_outstanding": total_outstanding,
            "customers_count": len(customers),
            "customers_with_dues": customers_with_dues,
            "overdue_14d_count": overdue_14d_count,
            "today_orders_count": len(today_orders),
            "today_orders_value": today_orders_value,
            "today_collections": today_collections,
            "pending_confirmations": int(pending_intake),
        },
        "customers": customers,
        "today_orders": today_orders,
    }


def get_customer_detail(shopkeeper_id: int, customer_id: int) -> dict[str, Any]:
    """Return full customer profile, computed balance, order history, and immutable ledger timeline."""
    with get_db() as conn:
        cust = conn.execute(
            """
            SELECT id, name, aliases_json, phone_masked, notes, created_at
            FROM customers
            WHERE id = ? AND shopkeeper_id = ?
            """,
            (customer_id, shopkeeper_id),
        ).fetchone()
        if cust is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Customer not found.",
            )

        balance = compute_customer_balance(conn, shopkeeper_id, customer_id)

        order_rows = conn.execute(
            """
            SELECT id, order_type, raw_message, total_amount, paid_amount, status, created_at
            FROM orders
            WHERE shopkeeper_id = ? AND customer_id = ?
            ORDER BY created_at DESC, id DESC
            """,
            (shopkeeper_id, customer_id),
        ).fetchall()

        order_ids = [int(r["id"]) for r in order_rows]
        items_by_order: dict[int, list[dict[str, Any]]] = {}
        if order_ids:
            placeholders = ",".join("?" for _ in order_ids)
            item_rows = conn.execute(
                f"""
                SELECT order_id, item_name, qty, unit, unit_price, line_total
                FROM order_items
                WHERE order_id IN ({placeholders})
                ORDER BY id ASC
                """,
                order_ids,
            ).fetchall()
            for ir in item_rows:
                items_by_order.setdefault(int(ir["order_id"]), []).append(
                    {
                        "item_name": str(ir["item_name"]),
                        "qty": float(ir["qty"]),
                        "unit": str(ir["unit"]),
                        "unit_price": round(float(ir["unit_price"]), 2),
                        "line_total": round(float(ir["line_total"]), 2),
                    }
                )

        ledger_rows = conn.execute(
            """
            SELECT id, order_id, entry_type, direction, amount, note, created_at
            FROM ledger_entries
            WHERE shopkeeper_id = ? AND customer_id = ?
            ORDER BY created_at ASC, id ASC
            """,
            (shopkeeper_id, customer_id),
        ).fetchall()

    running = 0.0
    timeline: list[dict[str, Any]] = []
    for lr in ledger_rows:
        amt = round(float(lr["amount"]), 2)
        if lr["direction"] == "debit":
            running = round(running + amt, 2)
        else:
            running = round(running - amt, 2)
        timeline.append(
            {
                "id": int(lr["id"]),
                "order_id": lr["order_id"],
                "entry_type": str(lr["entry_type"]),
                "direction": str(lr["direction"]),
                "amount": amt,
                "running_balance": running,
                "note": str(lr["note"] or ""),
                "created_at": str(lr["created_at"]),
            }
        )
    timeline.reverse()  # newest first for display

    orders = [
        {
            "id": int(r["id"]),
            "order_type": str(r["order_type"]),
            "raw_message": str(r["raw_message"] or ""),
            "total_amount": round(float(r["total_amount"]), 2),
            "paid_amount": round(float(r["paid_amount"]), 2),
            "status": str(r["status"]),
            "created_at": str(r["created_at"]),
            "items": items_by_order.get(int(r["id"]), []),
        }
        for r in order_rows
    ]

    try:
        aliases = json.loads(cust["aliases_json"] or "[]")
    except json.JSONDecodeError:
        aliases = []

    last_payment_at = next(
        (t["created_at"] for t in timeline if t["entry_type"] == "payment_credit"),
        None,
    )
    last_debit_at = next(
        (t["created_at"] for t in timeline if t["direction"] == "debit"),
        None,
    )
    days_since_payment = (
        _days_ago(last_payment_at)
        if last_payment_at
        else (_days_ago(last_debit_at) if balance > 0 else None)
    )

    return {
        "customer": {
            "id": int(cust["id"]),
            "name": str(cust["name"]),
            "aliases": aliases,
            "phone_masked": str(cust["phone_masked"] or ""),
            "notes": str(cust["notes"] or ""),
            "balance": balance,
            "last_payment_at": last_payment_at,
            "days_since_last_payment": days_since_payment,
        },
        "orders": orders,
        "ledger_entries": timeline,
    }


def create_customer(
    shopkeeper_id: int,
    name: str,
    phone: Optional[str] = "",
    aliases: Optional[list[str]] = None,
    notes: str = "",
) -> dict[str, Any]:
    """Create a new customer scoped to the authenticated shopkeeper."""
    clean_name = name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Customer name is required.")
    masked = mask_phone(phone)
    alias_list = [a.strip() for a in (aliases or []) if a and a.strip()]
    now_iso = utc_now_iso()
    with get_db() as conn:
        cur = conn.execute(
            """
            INSERT INTO customers (shopkeeper_id, name, aliases_json, phone_masked, notes, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (shopkeeper_id, clean_name, json.dumps(alias_list), masked, notes.strip(), now_iso),
        )
        cid = int(cur.lastrowid)
    return {
        "id": cid,
        "name": clean_name,
        "aliases": alias_list,
        "phone_masked": masked,
        "notes": notes.strip(),
        "balance": 0.0,
    }


def _assert_customer_belongs(
    conn: sqlite3.Connection, shopkeeper_id: int, customer_id: int
) -> sqlite3.Row:
    row = conn.execute(
        "SELECT id, name FROM customers WHERE id = ? AND shopkeeper_id = ?",
        (customer_id, shopkeeper_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Customer not found.")
    return row


def record_payment(
    shopkeeper_id: int,
    customer_id: int,
    amount: float,
    note: str = "Payment received",
    raw_message: str = "",
) -> dict[str, Any]:
    """Record a payment as an immutable credit entry in ledger_entries."""
    amt = round(float(amount), 2)
    if amt <= 0:
        raise HTTPException(status_code=400, detail="Payment amount must be greater than 0.")
    now_iso = utc_now_iso()
    with get_db() as conn:
        _assert_customer_belongs(conn, shopkeeper_id, customer_id)
        ord_cur = conn.execute(
            """
            INSERT INTO orders (
                shopkeeper_id, customer_id, order_type, raw_message,
                total_amount, paid_amount, status, created_at
            )
            VALUES (?, ?, 'payment', ?, 0.0, ?, 'confirmed', ?)
            """,
            (shopkeeper_id, customer_id, raw_message or note, amt, now_iso),
        )
        order_id = int(ord_cur.lastrowid)
        conn.execute(
            """
            INSERT INTO ledger_entries (
                shopkeeper_id, customer_id, order_id, entry_type, direction, amount, note, created_at
            )
            VALUES (?, ?, ?, 'payment_credit', 'credit', ?, ?, ?)
            """,
            (shopkeeper_id, customer_id, order_id, amt, note.strip() or "Payment received", now_iso),
        )
        new_balance = compute_customer_balance(conn, shopkeeper_id, customer_id)
    return {"order_id": order_id, "balance": new_balance, "amount": amt}


def record_adjustment(
    shopkeeper_id: int,
    customer_id: int,
    direction: str,
    amount: float,
    reason: str,
) -> dict[str, Any]:
    """Record an immutable adjustment entry without overwriting prior ledger history."""
    amt = round(float(amount), 2)
    if amt <= 0:
        raise HTTPException(status_code=400, detail="Adjustment amount must be greater than 0.")
    if direction not in ("debit", "credit"):
        raise HTTPException(status_code=400, detail="Direction must be 'debit' or 'credit'.")
    clean_reason = reason.strip()
    if not clean_reason:
        raise HTTPException(status_code=400, detail="Adjustment reason is required.")

    entry_type = "adjustment_debit" if direction == "debit" else "adjustment_credit"
    now_iso = utc_now_iso()
    with get_db() as conn:
        _assert_customer_belongs(conn, shopkeeper_id, customer_id)
        ord_cur = conn.execute(
            """
            INSERT INTO orders (
                shopkeeper_id, customer_id, order_type, raw_message,
                total_amount, paid_amount, status, created_at
            )
            VALUES (?, ?, 'adjustment', ?, ?, ?, 'confirmed', ?)
            """,
            (
                shopkeeper_id,
                customer_id,
                f"Adjustment ({direction}): {clean_reason}",
                amt if direction == "debit" else 0.0,
                amt if direction == "credit" else 0.0,
                now_iso,
            ),
        )
        order_id = int(ord_cur.lastrowid)
        conn.execute(
            """
            INSERT INTO ledger_entries (
                shopkeeper_id, customer_id, order_id, entry_type, direction, amount, note, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                shopkeeper_id,
                customer_id,
                order_id,
                entry_type,
                direction,
                amt,
                f"Adjustment: {clean_reason}",
                now_iso,
            ),
        )
        new_balance = compute_customer_balance(conn, shopkeeper_id, customer_id)
    return {"order_id": order_id, "balance": new_balance, "amount": amt, "direction": direction}


def record_confirmed_message(
    shopkeeper_id: int,
    customer_id: Optional[int],
    new_customer_name: Optional[str],
    new_customer_phone: Optional[str],
    msg_type: str,
    credit_or_paid: str,
    items: list[dict[str, Any]],
    payment_amount: Optional[float],
    raw_text: str,
    note: str = "",
    intake_id: Optional[int] = None,
) -> dict[str, Any]:
    """Commit a shopkeeper-confirmed message to SQLite orders, order_items, and ledger_entries."""
    now_iso = utc_now_iso()

    with get_db() as conn:
        if intake_id is not None:
            claim = conn.execute(
                """
                UPDATE intake_messages
                SET status = 'confirmed'
                WHERE id = ? AND shopkeeper_id = ? AND status = 'pending'
                """,
                (intake_id, shopkeeper_id),
            )
            if claim.rowcount == 0:
                existing_intake = conn.execute(
                    "SELECT status FROM intake_messages WHERE id = ? AND shopkeeper_id = ?",
                    (intake_id, shopkeeper_id),
                ).fetchone()
                if existing_intake is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Intake message not found.",
                    )
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This intake message has already been confirmed or dismissed.",
                )

        if customer_id is not None:
            cust_row = _assert_customer_belongs(conn, shopkeeper_id, customer_id)
            resolved_customer_id = int(cust_row["id"])
            resolved_customer_name = str(cust_row["name"])
        elif new_customer_name and new_customer_name.strip():
            clean_name = new_customer_name.strip()
            masked = mask_phone(new_customer_phone)
            cur = conn.execute(
                """
                INSERT INTO customers (shopkeeper_id, name, aliases_json, phone_masked, notes, created_at)
                VALUES (?, ?, '[]', ?, '', ?)
                """,
                (shopkeeper_id, clean_name, masked, now_iso),
            )
            resolved_customer_id = int(cur.lastrowid)
            resolved_customer_name = clean_name
        else:
            if msg_type == "query":
                resolved_customer_id = None
                resolved_customer_name = ""
            else:
                raise HTTPException(
                    status_code=400,
                    detail="Please select an existing customer or enter a new customer name before confirming.",
                )

        created_order_id: Optional[int] = None

        if msg_type == "order":
            if not items:
                raise HTTPException(status_code=400, detail="Order requires at least one item.")
            normalized_items: list[tuple[str, float, str, float, float]] = []
            for item in items:
                qty = float(item["qty"])
                unit_price = item.get("unit_price")
                line_total = item.get("line_total")
                if unit_price is None and line_total is None:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Price missing for '{item['name']}'. Please enter price before confirming.",
                    )
                if unit_price is None and line_total is not None:
                    line_val = round(float(line_total), 2)
                    unit_val = round(line_val / qty, 2)
                else:
                    unit_val = round(float(unit_price), 2)
                    line_val = round(float(line_total) if line_total is not None else qty * unit_val, 2)
                normalized_items.append(
                    (
                        str(item["name"]).strip(),
                        qty,
                        str(item.get("unit") or "pcs").strip(),
                        unit_val,
                        line_val,
                    )
                )

            total_amount = round(sum(row[4] for row in normalized_items), 2)
            if credit_or_paid == "paid":
                paid_val = round(float(payment_amount) if payment_amount is not None else total_amount, 2)
                order_type = "paid_order"
            elif credit_or_paid == "partial":
                paid_val = round(float(payment_amount or 0.0), 2)
                order_type = "credit_order"
            else:
                paid_val = 0.0
                order_type = "credit_order"

            ord_cur = conn.execute(
                """
                INSERT INTO orders (
                    shopkeeper_id, customer_id, order_type, raw_message,
                    total_amount, paid_amount, status, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, 'confirmed', ?)
                """,
                (
                    shopkeeper_id,
                    resolved_customer_id,
                    order_type,
                    raw_text,
                    total_amount,
                    paid_val,
                    now_iso,
                ),
            )
            created_order_id = int(ord_cur.lastrowid)

            for item_name, qty, unit, unit_price, line_total in normalized_items:
                conn.execute(
                    """
                    INSERT INTO order_items (order_id, item_name, qty, unit, unit_price, line_total)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (created_order_id, item_name, qty, unit, unit_price, line_total),
                )

            if total_amount > 0:
                conn.execute(
                    """
                    INSERT INTO ledger_entries (
                        shopkeeper_id, customer_id, order_id, entry_type, direction, amount, note, created_at
                    )
                    VALUES (?, ?, ?, 'order_debit', 'debit', ?, ?, ?)
                    """,
                    (
                        shopkeeper_id,
                        resolved_customer_id,
                        created_order_id,
                        total_amount,
                        note.strip() or f"Order #{created_order_id}",
                        now_iso,
                    ),
                )

            if paid_val > 0:
                conn.execute(
                    """
                    INSERT INTO ledger_entries (
                        shopkeeper_id, customer_id, order_id, entry_type, direction, amount, note, created_at
                    )
                    VALUES (?, ?, ?, 'payment_credit', 'credit', ?, ?, ?)
                    """,
                    (
                        shopkeeper_id,
                        resolved_customer_id,
                        created_order_id,
                        paid_val,
                        f"Paid with order #{created_order_id}",
                        now_iso,
                    ),
                )

        elif msg_type == "payment":
            if payment_amount is None or float(payment_amount) <= 0:
                raise HTTPException(status_code=400, detail="Payment amount must be greater than 0.")
            amt = round(float(payment_amount), 2)
            ord_cur = conn.execute(
                """
                INSERT INTO orders (
                    shopkeeper_id, customer_id, order_type, raw_message,
                    total_amount, paid_amount, status, created_at
                )
                VALUES (?, ?, 'payment', ?, 0.0, ?, 'confirmed', ?)
                """,
                (shopkeeper_id, resolved_customer_id, raw_text, amt, now_iso),
            )
            created_order_id = int(ord_cur.lastrowid)
            conn.execute(
                """
                INSERT INTO ledger_entries (
                    shopkeeper_id, customer_id, order_id, entry_type, direction, amount, note, created_at
                )
                VALUES (?, ?, ?, 'payment_credit', 'credit', ?, ?, ?)
                """,
                (
                    shopkeeper_id,
                    resolved_customer_id,
                    created_order_id,
                    amt,
                    note.strip() or "WhatsApp/SMS payment",
                    now_iso,
                ),
            )

        if intake_id is not None and resolved_customer_id is not None:
            conn.execute(
                """
                UPDATE intake_messages
                SET customer_id = COALESCE(?, customer_id)
                WHERE id = ? AND shopkeeper_id = ?
                """,
                (resolved_customer_id, intake_id, shopkeeper_id),
            )

        balance = (
            compute_customer_balance(conn, shopkeeper_id, resolved_customer_id)
            if resolved_customer_id is not None
            else 0.0
        )

    return {
        "order_id": created_order_id,
        "customer_id": resolved_customer_id,
        "customer_name": resolved_customer_name,
        "balance": balance,
    }


def build_payment_reminder(
    shopkeeper_id: int,
    shop_name: str,
    customer_id: int,
    memory_context: str = "",
    lang: str = "hi",
) -> dict[str, Any]:
    """Generate a polite, editable WhatsApp/SMS payment reminder from exact SQLite balances."""
    detail = get_customer_detail(shopkeeper_id, customer_id)
    cust = detail["customer"]
    balance = float(cust["balance"])
    name = cust["name"]
    lang_code = (lang or "hi").strip().lower()
    if lang_code not in ("en", "hi", "mr", "gu"):
        lang_code = "hi"

    recent_items: list[str] = []
    for order in detail["orders"]:
        if order["order_type"] in ("credit_order", "paid_order") and order["items"]:
            for it in order["items"][:3]:
                recent_items.append(it["item_name"])
            if len(recent_items) >= 3:
                break

    items_phrase = f" ({', '.join(recent_items[:3])})" if recent_items else ""
    days = cust["days_since_last_payment"]
    bal_str = f"₹{balance:,.0f}"

    if balance <= 0:
        if lang_code == "en":
            draft = (
                f"Hello {name} ji, thank you from {shop_name}! "
                f"Your khata account is completely settled (Balance: ₹0). "
                f"Feel free to message anytime for your next order."
            )
        elif lang_code == "mr":
            draft = (
                f"नमस्कार {name} जी, {shop_name} तर्फे धन्यवाद! "
                f"तुमचे खाते सध्या पूर्णपणे जमा आहे (बाकी: ₹0). "
                f"पुढील सामानासाठी कधीही मेसेज करा."
            )
        elif lang_code == "gu":
            draft = (
                f"નમસ્તે {name} જી, {shop_name} તરફથી આભાર! "
                f"તમારું ખાતું હાલમાં સંપૂર્ણપણે ચોખ્ખું છે (બાકી: ₹0). "
                f"આગળના કરિયાણા માટે ગમે ત્યારે મેસેજ કરજો."
            )
        else:
            draft = (
                f"Namaste {name} ji, {shop_name} ki taraf se dhanyawad! "
                f"Aapka khata abhi bilkul clear hai (Balance: ₹0). "
                f"Kisi bhi samaan ke liye message kar dijiyega."
            )
    else:
        if lang_code == "en":
            days_note = f" (pending for {days} days)" if days and days >= 7 else ""
            draft = (
                f"Hello {name} ji, a polite reminder from {shop_name} that "
                f"your current khata balance is {bal_str}{items_phrase}{days_note}. "
                f"Please settle via UPI or cash at your convenience. Thank you!"
            )
        elif lang_code == "mr":
            days_note = f" (मागील {days} दिवसांपासून बाकी)" if days and days >= 7 else ""
            draft = (
                f"नमस्कार {name} जी, {shop_name} मधून नम्र आठवण की "
                f"तुमच्या खात्यात {bal_str} बाकी आहेत{items_phrase}{days_note}. "
                f"कृपया सोयीनुसार UPI किंवा रोख रकमेने जमा करा. धन्यवाद!"
            )
        elif lang_code == "gu":
            days_note = f" (છેલ્લા {days} દિવસથી બાકી)" if days and days >= 7 else ""
            draft = (
                f"નમસ્તે {name} જી, {shop_name} તરફથી નમ્ર યાદગીરી કે "
                f"તમારા ખાતામાં {bal_str} બાકી છે{items_phrase}{days_note}. "
                f"અનુકૂળતા મુજબ UPI અથવા રોકડથી જમા કરાવવા વિનંતી. આભાર!"
            )
        else:
            days_note = f" (pichle {days} dinon ka hisab)" if days and days >= 7 else ""
            draft = (
                f"Namaste {name} ji, {shop_name} se vinamra yaad-dilaani hai ki "
                f"aapke khate mein {bal_str} baaki hain{items_phrase}{days_note}. "
                f"Jab suvidha ho UPI ya cash se jama kar dijiyega. Dhanyawad!"
            )

    return {
        "customer_id": customer_id,
        "customer_name": name,
        "balance": balance,
        "language": lang_code,
        "available_languages": ["hi", "en", "mr", "gu"],
        "draft": draft,
        "memory_hint": memory_context.strip() if memory_context else "",
    }


def build_ledger_snapshot_text(shopkeeper_id: int) -> str:
    """Create a concise, accurate SQLite ledger summary for grounding the assistant."""
    dash = get_dashboard(shopkeeper_id)
    s = dash["summary"]
    lines = [
        f"Total Outstanding Udhaar: ₹{s['total_outstanding']:.2f}",
        f"Customers with dues: {s['customers_with_dues']} of {s['customers_count']}",
        f"Overdue >= 14 days: {s['overdue_14d_count']} customers",
        f"Today's Orders: {s['today_orders_count']} (₹{s['today_orders_value']:.2f})",
        f"Today's Collections: ₹{s['today_collections']:.2f}",
        "",
        "Customers (sorted by balance descending):",
    ]
    for c in dash["customers"]:
        aliases_txt = f" (also: {', '.join(c['aliases'])})" if c["aliases"] else ""
        days_txt = (
            f", no payment for {c['days_since_last_payment']} days"
            if c["days_since_last_payment"] is not None
            else ""
        )
        lines.append(
            f"- {c['name']}{aliases_txt}: Balance ₹{c['balance']:.2f}, "
            f"Debits ₹{c['total_debits']:.2f}, Credits ₹{c['total_credits']:.2f}{days_txt}"
        )

    with get_db() as conn:
        recent_orders = conn.execute(
            """
            SELECT o.id, c.name AS customer_name, o.order_type, o.total_amount, o.paid_amount, o.created_at
            FROM orders o
            JOIN customers c ON c.id = o.customer_id
            WHERE o.shopkeeper_id = ? AND o.status = 'confirmed'
            ORDER BY o.created_at DESC
            LIMIT 25
            """,
            (shopkeeper_id,),
        ).fetchall()
        order_ids = [int(r["id"]) for r in recent_orders]
        items_map: dict[int, list[str]] = {}
        if order_ids:
            placeholders = ",".join("?" for _ in order_ids)
            for ir in conn.execute(
                f"SELECT order_id, item_name, qty, unit, line_total FROM order_items WHERE order_id IN ({placeholders})",
                order_ids,
            ).fetchall():
                items_map.setdefault(int(ir["order_id"]), []).append(
                    f"{ir['qty']:g} {ir['unit']} {ir['item_name']} (₹{ir['line_total']:.0f})"
                )

    lines.append("")
    lines.append("Recent Confirmed Orders & Payments:")
    for ro in recent_orders:
        oid = int(ro["id"])
        item_desc = ", ".join(items_map.get(oid, []))
        date_only = _ist_date_str(str(ro["created_at"]))
        if ro["order_type"] == "payment":
            lines.append(
                f"- [{date_only}] {ro['customer_name']}: Payment ₹{ro['paid_amount']:.2f}"
            )
        elif ro["order_type"] == "adjustment":
            lines.append(
                f"- [{date_only}] {ro['customer_name']}: Adjustment total ₹{ro['total_amount']:.2f} / paid ₹{ro['paid_amount']:.2f}"
            )
        else:
            lines.append(
                f"- [{date_only}] {ro['customer_name']} ({ro['order_type']}): {item_desc} | Total ₹{ro['total_amount']:.2f}, Paid ₹{ro['paid_amount']:.2f}"
            )
    return "\n".join(lines)


def wipe_shopkeeper_ledger_data(shopkeeper_id: int) -> dict[str, int]:
    """Delete all local SQLite operational records for a single shopkeeper (used by Forget me)."""
    with get_db() as conn:
        counts = {}
        for table in ("chat_messages", "intake_messages", "ledger_entries", "orders", "customers"):
            cur = conn.execute(f"DELETE FROM {table} WHERE shopkeeper_id = ?", (shopkeeper_id,))
            counts[table] = int(cur.rowcount)
    return counts
