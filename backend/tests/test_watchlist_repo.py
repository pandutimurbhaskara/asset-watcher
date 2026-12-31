from pathlib import Path
import uuid

import pytest

from app.repositories.db import generate_uuid7, get_connection, init_db
from app.repositories.watchlist_repo import (
    DuplicateAssetError,
    InvalidReorderPayloadError,
    ItemNotFoundError,
    ReorderConflictError,
    WatchlistNotFoundError,
    WatchlistRepository,
)


def _make_repo(tmp_path: Path) -> tuple[WatchlistRepository, str]:
    db_path = str(tmp_path / "test.db")
    init_db(db_path)
    return WatchlistRepository(db_path), db_path


def test_generate_uuid7_is_valid_rfc9562_and_strictly_monotonic(tmp_path: Path) -> None:
    generated = [generate_uuid7() for _ in range(5000)]
    assert len(set(generated)) == 5000
    for raw in generated[:50]:
        parsed = uuid.UUID(raw)
        assert parsed.version == 7
        assert parsed.variant == uuid.RFC_4122
        assert str(parsed) == raw
    assert generated == sorted(generated)

    repo, _ = _make_repo(tmp_path)
    first = repo.create_watchlist("First")
    second = repo.create_watchlist("Second")
    third = repo.create_watchlist("Third")
    assert [w.name for w in repo.list_watchlists()] == ["First", "Second", "Third"]
    assert uuid.UUID(first.id).version == 7
    assert first.id < second.id < third.id


def test_delete_watchlist_cascades_items(tmp_path: Path) -> None:
    repo, db_path = _make_repo(tmp_path)
    wl = repo.create_watchlist("Core")
    repo.add_item(wl.id, "stock", "AAPL", "AAPL", "Apple Inc.", "NASDAQ")
    repo.add_item(wl.id, "crypto", "ethereum", "ETH", "Ethereum", "Rank #2")

    repo.delete_watchlist(wl.id)

    with pytest.raises(WatchlistNotFoundError):
        repo.get_watchlist(wl.id)

    conn = get_connection(db_path)
    try:
        count = conn.execute("SELECT COUNT(*) FROM watchlist_items").fetchone()[0]
    finally:
        conn.close()
    assert count == 0


def test_duplicate_asset_raises_and_eth_stock_vs_crypto_allowed(tmp_path: Path) -> None:
    repo, _ = _make_repo(tmp_path)
    wl = repo.create_watchlist("Mixed")

    eth_stock, v2 = repo.add_item(wl.id, "stock", "ETH", "ETH", "Grayscale ETH ETF", "NYSEArca")
    eth_coin, v3 = repo.add_item(wl.id, "crypto", "ethereum", "ETH", "Ethereum", "Rank #2")

    assert eth_stock.position == 0
    assert eth_coin.position == 1
    assert (v2, v3) == (2, 3)
    assert repo.has_asset(wl.id, "stock", "ETH") is True
    assert repo.has_asset(wl.id, "crypto", "ethereum") is True

    with pytest.raises(DuplicateAssetError):
        repo.add_item(wl.id, "stock", "ETH", "ETH", "Grayscale ETH ETF", "NYSEArca")


def test_remove_item_compacts_positions_and_bumps_version(tmp_path: Path) -> None:
    repo, _ = _make_repo(tmp_path)
    wl = repo.create_watchlist("Tech")
    i1, _ = repo.add_item(wl.id, "stock", "AAPL", "AAPL", "Apple", "NASDAQ")
    i2, _ = repo.add_item(wl.id, "stock", "MSFT", "MSFT", "Microsoft", "NASDAQ")
    i3, v4 = repo.add_item(wl.id, "stock", "NVDA", "NVDA", "NVIDIA", "NASDAQ")
    assert v4 == 4

    v5 = repo.remove_item(wl.id, i2.id)
    assert v5 == 5

    items = repo.list_items(wl.id)
    assert [(i.id, i.position) for i in items] == [(i1.id, 0), (i3.id, 1)]

    with pytest.raises(ItemNotFoundError):
        repo.remove_item(wl.id, "00000000-0000-7000-8000-000000000000")
    assert repo.get_watchlist(wl.id).version == 5


def test_reorder_rejects_stale_version_missing_item_extra_item_and_duplicate_ids(
    tmp_path: Path,
) -> None:
    repo, _ = _make_repo(tmp_path)
    wl = repo.create_watchlist("Ordered")
    i1, _ = repo.add_item(wl.id, "stock", "AAPL", "AAPL", "Apple", "NASDAQ")
    i2, _ = repo.add_item(wl.id, "stock", "MSFT", "MSFT", "Microsoft", "NASDAQ")
    i3, current_version = repo.add_item(wl.id, "crypto", "bitcoin", "BTC", "Bitcoin", "Rank #1")

    with pytest.raises(ReorderConflictError):
        repo.reorder_items(wl.id, expected_version=current_version - 1, item_ids=[i3.id, i2.id, i1.id])

    with pytest.raises(ReorderConflictError):
        repo.reorder_items(wl.id, expected_version=current_version, item_ids=[i2.id, i1.id])

    with pytest.raises(ReorderConflictError):
        repo.reorder_items(
            wl.id,
            expected_version=current_version,
            item_ids=[i3.id, i2.id, i1.id, "00000000-0000-7000-8000-000000000000"],
        )

    with pytest.raises(InvalidReorderPayloadError):
        repo.reorder_items(wl.id, expected_version=current_version, item_ids=[i1.id, i1.id, i2.id])

    new_version = repo.reorder_items(wl.id, expected_version=current_version, item_ids=[i3.id, i1.id, i2.id])
    assert new_version == current_version + 1
    assert [(i.id, i.position) for i in repo.list_items(wl.id)] == [
        (i3.id, 0),
        (i1.id, 1),
        (i2.id, 2),
    ]


def test_get_watchlist_with_items_returns_consistent_snapshot(tmp_path: Path) -> None:
    repo, _ = _make_repo(tmp_path)
    wl = repo.create_watchlist("Snap")
    i1, _ = repo.add_item(wl.id, "stock", "AAPL", "AAPL", "Apple", "NASDAQ")
    i2, v3 = repo.add_item(wl.id, "crypto", "ethereum", "ETH", "Ethereum", "Rank #2")

    record, items = repo.get_watchlist_with_items(wl.id)
    assert record.id == wl.id
    assert record.version == v3
    assert record.item_count == 2
    assert [i.id for i in items] == [i1.id, i2.id]

    with pytest.raises(WatchlistNotFoundError):
        repo.get_watchlist_with_items("00000000-0000-7000-8000-000000000000")

