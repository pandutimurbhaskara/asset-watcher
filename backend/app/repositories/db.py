from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
import secrets
import sqlite3
import threading
import time
import uuid

_UUID7_LOCK = threading.Lock()
_last_ts_ms = -1
_last_rand_a = 0


def generate_uuid7() -> str:
    """Generate a monotonic RFC 9562 UUIDv7 string."""
    global _last_ts_ms, _last_rand_a
    with _UUID7_LOCK:
        ts_ms = time.time_ns() // 1_000_000
        if ts_ms <= _last_ts_ms:
            ts_ms = _last_ts_ms
            _last_rand_a += 1
            if _last_rand_a > 0xFFF:
                ts_ms += 1
                _last_ts_ms = ts_ms
                _last_rand_a = secrets.randbits(11)
        else:
            _last_ts_ms = ts_ms
            # Leave bit 11 as 0 so at least 2048 same-ms increments fit without carry.
            _last_rand_a = secrets.randbits(11)
        rand_a = _last_rand_a

    rand_b = secrets.randbits(62)
    value = (
        ((ts_ms & 0xFFFFFFFFFFFF) << 80)
        | (0x7 << 76)
        | (rand_a << 64)
        | (0b10 << 62)
        | rand_b
    )
    return str(uuid.UUID(int=value))


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS watchlists (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS watchlist_items (
    id TEXT PRIMARY KEY,
    watchlist_id TEXT NOT NULL,
    asset_type TEXT NOT NULL CHECK (asset_type IN ('stock', 'crypto')),
    provider_id TEXT NOT NULL,
    symbol TEXT NOT NULL,
    name TEXT NOT NULL,
    exchange_or_market TEXT,
    position INTEGER NOT NULL,
    added_at TEXT NOT NULL,
    FOREIGN KEY (watchlist_id) REFERENCES watchlists(id) ON DELETE CASCADE,
    UNIQUE (watchlist_id, asset_type, provider_id)
);

CREATE INDEX IF NOT EXISTS idx_watchlist_items_watchlist_order
ON watchlist_items (watchlist_id, position, id);
"""


def get_connection(db_path: str) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path, isolation_level=None, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


@contextmanager
def write_transaction(db_path: str) -> Iterator[sqlite3.Connection]:
    conn = get_connection(db_path)
    try:
        conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.execute("COMMIT")
    except Exception:
        if conn.in_transaction:
            conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


def init_db(db_path: str) -> None:
    if db_path != ":memory:":
        Path(db_path).expanduser().parent.mkdir(parents=True, exist_ok=True)
    conn = get_connection(db_path)
    try:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(SCHEMA_SQL)
    finally:
        conn.close()
