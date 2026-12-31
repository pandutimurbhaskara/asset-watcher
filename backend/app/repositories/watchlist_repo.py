from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import sqlite3

from app.repositories.db import generate_uuid7, get_connection, write_transaction


class WatchlistNotFoundError(Exception):
    pass


class ItemNotFoundError(Exception):
    pass


class DuplicateAssetError(Exception):
    pass


class ReorderConflictError(Exception):
    pass


class InvalidReorderPayloadError(Exception):
    pass


@dataclass(frozen=True)
class WatchlistRecord:
    id: str
    name: str
    version: int
    item_count: int
    created_at: str


@dataclass(frozen=True)
class WatchlistItemRecord:
    id: str
    watchlist_id: str
    asset_type: str
    provider_id: str
    symbol: str
    name: str
    exchange_or_market: str | None
    position: int
    added_at: str


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _row_to_item(row: sqlite3.Row) -> WatchlistItemRecord:
    return WatchlistItemRecord(
        id=row["id"],
        watchlist_id=row["watchlist_id"],
        asset_type=row["asset_type"],
        provider_id=row["provider_id"],
        symbol=row["symbol"],
        name=row["name"],
        exchange_or_market=row["exchange_or_market"],
        position=row["position"],
        added_at=row["added_at"],
    )


class WatchlistRepository:
    # shortcut: sync sqlite3 on local file takes <1ms for 1-2 phones; move to to_thread or Postgres if multi-user concurrency grows
    def __init__(self, db_path: str) -> None:
        self._db_path = db_path

    def create_watchlist(self, name: str) -> WatchlistRecord:
        watchlist_id = generate_uuid7()
        now = _utc_now_iso()
        with write_transaction(self._db_path) as conn:
            conn.execute(
                "INSERT INTO watchlists (id, name, version, created_at) VALUES (?, ?, 1, ?)",
                (watchlist_id, name, now),
            )
        return WatchlistRecord(
            id=watchlist_id,
            name=name,
            version=1,
            item_count=0,
            created_at=now,
        )

    def list_watchlists(self) -> list[WatchlistRecord]:
        conn = get_connection(self._db_path)
        try:
            rows = conn.execute(
                """
                SELECT w.id, w.name, w.version, w.created_at, COUNT(i.id) AS item_count
                FROM watchlists w
                LEFT JOIN watchlist_items i ON i.watchlist_id = w.id
                GROUP BY w.id
                ORDER BY w.id ASC
                """
            ).fetchall()
        finally:
            conn.close()
        return [
            WatchlistRecord(
                id=row["id"],
                name=row["name"],
                version=row["version"],
                item_count=row["item_count"],
                created_at=row["created_at"],
            )
            for row in rows
        ]

    def get_watchlist(self, watchlist_id: str) -> WatchlistRecord:
        conn = get_connection(self._db_path)
        try:
            row = conn.execute(
                """
                SELECT w.id, w.name, w.version, w.created_at, COUNT(i.id) AS item_count
                FROM watchlists w
                LEFT JOIN watchlist_items i ON i.watchlist_id = w.id
                WHERE w.id = ?
                GROUP BY w.id
                """,
                (watchlist_id,),
            ).fetchone()
        finally:
            conn.close()
        if row is None:
            raise WatchlistNotFoundError(f"Watchlist {watchlist_id} not found")
        return WatchlistRecord(
            id=row["id"],
            name=row["name"],
            version=row["version"],
            item_count=row["item_count"],
            created_at=row["created_at"],
        )

    def delete_watchlist(self, watchlist_id: str) -> None:
        with write_transaction(self._db_path) as conn:
            cursor = conn.execute("DELETE FROM watchlists WHERE id = ?", (watchlist_id,))
            if cursor.rowcount == 0:
                raise WatchlistNotFoundError(f"Watchlist {watchlist_id} not found")

    def list_items(self, watchlist_id: str) -> list[WatchlistItemRecord]:
        conn = get_connection(self._db_path)
        try:
            exists = conn.execute(
                "SELECT 1 FROM watchlists WHERE id = ?", (watchlist_id,)
            ).fetchone()
            if exists is None:
                raise WatchlistNotFoundError(f"Watchlist {watchlist_id} not found")
            rows = conn.execute(
                """
                SELECT id, watchlist_id, asset_type, provider_id, symbol, name,
                       exchange_or_market, position, added_at
                FROM watchlist_items
                WHERE watchlist_id = ?
                ORDER BY position ASC, id ASC
                """,
                (watchlist_id,),
            ).fetchall()
        finally:
            conn.close()
        return [_row_to_item(row) for row in rows]

    def get_watchlist_with_items(
        self, watchlist_id: str
    ) -> tuple[WatchlistRecord, list[WatchlistItemRecord]]:
        conn = get_connection(self._db_path)
        try:
            conn.execute("BEGIN")
            wl_row = conn.execute(
                """
                SELECT id, name, version, created_at
                FROM watchlists
                WHERE id = ?
                """,
                (watchlist_id,),
            ).fetchone()
            if wl_row is None:
                raise WatchlistNotFoundError(f"Watchlist {watchlist_id} not found")
            item_rows = conn.execute(
                """
                SELECT id, watchlist_id, asset_type, provider_id, symbol, name,
                       exchange_or_market, position, added_at
                FROM watchlist_items
                WHERE watchlist_id = ?
                ORDER BY position ASC, id ASC
                """,
                (watchlist_id,),
            ).fetchall()
            conn.execute("COMMIT")
        except Exception:
            if conn.in_transaction:
                conn.execute("ROLLBACK")
            raise
        finally:
            conn.close()

        items = [_row_to_item(row) for row in item_rows]
        wl = WatchlistRecord(
            id=wl_row["id"],
            name=wl_row["name"],
            version=wl_row["version"],
            item_count=len(items),
            created_at=wl_row["created_at"],
        )
        return wl, items

    def has_asset(self, watchlist_id: str, asset_type: str, provider_id: str) -> bool:
        conn = get_connection(self._db_path)
        try:
            row = conn.execute(
                """
                SELECT 1 FROM watchlist_items
                WHERE watchlist_id = ? AND asset_type = ? AND provider_id = ?
                """,
                (watchlist_id, asset_type, provider_id),
            ).fetchone()
        finally:
            conn.close()
        return row is not None

    def add_item(
        self,
        watchlist_id: str,
        asset_type: str,
        provider_id: str,
        symbol: str,
        name: str,
        exchange_or_market: str | None,
    ) -> tuple[WatchlistItemRecord, int]:
        item_id = generate_uuid7()
        now = _utc_now_iso()
        with write_transaction(self._db_path) as conn:
            wl_row = conn.execute(
                "SELECT version FROM watchlists WHERE id = ?", (watchlist_id,)
            ).fetchone()
            if wl_row is None:
                raise WatchlistNotFoundError(f"Watchlist {watchlist_id} not found")

            pos_row = conn.execute(
                "SELECT COALESCE(MAX(position), -1) + 1 AS next_pos FROM watchlist_items WHERE watchlist_id = ?",
                (watchlist_id,),
            ).fetchone()
            next_pos = int(pos_row["next_pos"])

            try:
                conn.execute(
                    """
                    INSERT INTO watchlist_items (
                        id, watchlist_id, asset_type, provider_id, symbol, name,
                        exchange_or_market, position, added_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        item_id,
                        watchlist_id,
                        asset_type,
                        provider_id,
                        symbol,
                        name,
                        exchange_or_market,
                        next_pos,
                        now,
                    ),
                )
            except sqlite3.IntegrityError as exc:
                raise DuplicateAssetError(
                    f"Asset ({asset_type}, {provider_id}) is already in watchlist {watchlist_id}"
                ) from exc

            new_version = int(wl_row["version"]) + 1
            conn.execute(
                "UPDATE watchlists SET version = ? WHERE id = ?",
                (new_version, watchlist_id),
            )

        return (
            WatchlistItemRecord(
                id=item_id,
                watchlist_id=watchlist_id,
                asset_type=asset_type,
                provider_id=provider_id,
                symbol=symbol,
                name=name,
                exchange_or_market=exchange_or_market,
                position=next_pos,
                added_at=now,
            ),
            new_version,
        )

    def remove_item(self, watchlist_id: str, item_id: str) -> int:
        with write_transaction(self._db_path) as conn:
            wl_row = conn.execute(
                "SELECT version FROM watchlists WHERE id = ?", (watchlist_id,)
            ).fetchone()
            if wl_row is None:
                raise WatchlistNotFoundError(f"Watchlist {watchlist_id} not found")

            cursor = conn.execute(
                "DELETE FROM watchlist_items WHERE id = ? AND watchlist_id = ?",
                (item_id, watchlist_id),
            )
            if cursor.rowcount == 0:
                raise ItemNotFoundError(
                    f"Item {item_id} not found in watchlist {watchlist_id}"
                )

            remaining = conn.execute(
                """
                SELECT id FROM watchlist_items
                WHERE watchlist_id = ?
                ORDER BY position ASC, id ASC
                """,
                (watchlist_id,),
            ).fetchall()
            for new_pos, row in enumerate(remaining):
                conn.execute(
                    "UPDATE watchlist_items SET position = ? WHERE id = ?",
                    (new_pos, row["id"]),
                )

            new_version = int(wl_row["version"]) + 1
            conn.execute(
                "UPDATE watchlists SET version = ? WHERE id = ?",
                (new_version, watchlist_id),
            )
            return new_version

    def reorder_items(
        self, watchlist_id: str, expected_version: int, item_ids: list[str]
    ) -> int:
        if len(item_ids) != len(set(item_ids)):
            raise InvalidReorderPayloadError("item_ids must not contain duplicates")

        with write_transaction(self._db_path) as conn:
            wl_row = conn.execute(
                "SELECT version FROM watchlists WHERE id = ?", (watchlist_id,)
            ).fetchone()
            if wl_row is None:
                raise WatchlistNotFoundError(f"Watchlist {watchlist_id} not found")

            current_version = int(wl_row["version"])
            if current_version != expected_version:
                raise ReorderConflictError(
                    f"Watchlist was modified (expected version {expected_version}, "
                    f"current version {current_version}). Refresh and try again."
                )

            current_rows = conn.execute(
                "SELECT id FROM watchlist_items WHERE watchlist_id = ?",
                (watchlist_id,),
            ).fetchall()
            current_ids = {str(row["id"]) for row in current_rows}
            if set(item_ids) != current_ids:
                raise ReorderConflictError(
                    "Item list does not match current watchlist items. Refresh and try again."
                )

            for pos, item_id in enumerate(item_ids):
                conn.execute(
                    "UPDATE watchlist_items SET position = ? WHERE id = ? AND watchlist_id = ?",
                    (pos, item_id, watchlist_id),
                )

            new_version = current_version + 1
            conn.execute(
                "UPDATE watchlists SET version = ? WHERE id = ?",
                (new_version, watchlist_id),
            )
            return new_version
