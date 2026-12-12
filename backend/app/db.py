"""SQLite database initialization, connection management, and ledger balance helpers."""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Optional

from .config import settings

SCHEMA_SQL = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS shopkeepers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    shop_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    firebase_uid TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shopkeeper_id INTEGER NOT NULL REFERENCES shopkeepers(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    aliases_json TEXT NOT NULL DEFAULT '[]',
    phone_masked TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_customers_shopkeeper ON customers(shopkeeper_id);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shopkeeper_id INTEGER NOT NULL REFERENCES shopkeepers(id) ON DELETE CASCADE,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    order_type TEXT NOT NULL CHECK (order_type IN ('credit_order', 'paid_order', 'payment', 'adjustment')),
    raw_message TEXT NOT NULL DEFAULT '',
    total_amount REAL NOT NULL DEFAULT 0,
    paid_amount REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_orders_shopkeeper_created ON orders(shopkeeper_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);

CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    item_name TEXT NOT NULL,
    qty REAL NOT NULL CHECK (qty > 0),
    unit TEXT NOT NULL DEFAULT 'pcs',
    unit_price REAL NOT NULL CHECK (unit_price >= 0),
    line_total REAL NOT NULL CHECK (line_total >= 0)
);

CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS ledger_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shopkeeper_id INTEGER NOT NULL REFERENCES shopkeepers(id) ON DELETE CASCADE,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    entry_type TEXT NOT NULL CHECK (
        entry_type IN ('order_debit', 'payment_credit', 'adjustment_debit', 'adjustment_credit')
    ),
    direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
    amount REAL NOT NULL CHECK (amount > 0),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ledger_shopkeeper_customer ON ledger_entries(shopkeeper_id, customer_id, created_at);

CREATE TABLE IF NOT EXISTS intake_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shopkeeper_id INTEGER NOT NULL REFERENCES shopkeepers(id) ON DELETE CASCADE,
    customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
    raw_text TEXT NOT NULL,
    channel TEXT NOT NULL DEFAULT 'whatsapp',
    extracted_json TEXT NOT NULL DEFAULT '{}',
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'dismissed')),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_intake_shopkeeper_status ON intake_messages(shopkeeper_id, status, created_at);

CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    shopkeeper_id INTEGER NOT NULL REFERENCES shopkeepers(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    memory_used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_shopkeeper ON chat_messages(shopkeeper_id, id);
"""


def get_connection(db_path: Optional[Path] = None) -> sqlite3.Connection:
    """Create a SQLite connection with row_factory and foreign keys enabled."""
    target = Path(db_path) if db_path is not None else settings.database_path
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


@contextmanager
def get_db(db_path: Optional[Path] = None) -> Iterator[sqlite3.Connection]:
    """Transactional context manager for SQLite operations."""
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Optional[Path] = None) -> None:
    """Create all tables and indexes if they do not exist."""
    with get_db(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(shopkeepers)").fetchall()
        }
        if "firebase_uid" not in cols:
            conn.execute("ALTER TABLE shopkeepers ADD COLUMN firebase_uid TEXT")
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_shopkeepers_firebase_uid "
            "ON shopkeepers(firebase_uid) WHERE firebase_uid IS NOT NULL"
        )


def compute_customer_balance(
    conn: sqlite3.Connection, shopkeeper_id: int, customer_id: int
) -> float:
    """Compute a customer's current udhaar balance solely from ledger_entries."""
    row = conn.execute(
        """
        SELECT COALESCE(
            SUM(CASE WHEN direction = 'debit' THEN amount ELSE -amount END),
            0.0
        ) AS balance
        FROM ledger_entries
        WHERE shopkeeper_id = ? AND customer_id = ?
        """,
        (shopkeeper_id, customer_id),
    ).fetchone()
    return round(float(row["balance"] if row else 0.0), 2)
