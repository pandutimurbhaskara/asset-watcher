import json
from pathlib import Path
import uuid

import httpx
import pytest

from tests.conftest import (
    COINGECKO_BASE_URL,
    YAHOO_BASE_URL,
    load_fixture,
    make_client,
    make_yahoo_chart_payload,
)


def test_watchlist_crud_and_cascade_delete(tmp_path: Path) -> None:
    with make_client(tmp_path) as (client, _, _):
        health = client.get("/health")
        assert health.status_code == 200
        assert health.json() == {"status": "ok"}

        created = client.post("/watchlists", json={"name": "  Core  "})
        assert created.status_code == 201
        wl = created.json()
        assert uuid.UUID(wl["id"]).version == 7
        assert wl["name"] == "Core"
        assert wl["version"] == 1
        assert wl["item_count"] == 0

        listed = client.get("/watchlists")
        assert listed.status_code == 200
        assert len(listed.json()) == 1

        deleted = client.delete(f"/watchlists/{wl['id']}")
        assert deleted.status_code == 204

        missing = client.get(f"/watchlists/{wl['id']}")
        assert missing.status_code == 404


def test_add_eth_stock_and_eth_crypto_both_succeed_and_duplicates_return_409(
    tmp_path: Path,
) -> None:
    eth_coin_fixture = load_fixture("coingecko_market_chart_ethereum.json")
    eth_stock_chart = make_yahoo_chart_payload(
        symbol="ETH",
        prev_close=14.82,
        latest_close=14.64,
        name="Grayscale Ethereum Mini Trust ETF",
        exchange="NYSEArca",
        instrument_type="ETF",
    )

    with make_client(tmp_path) as (client, _, router):
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/ETH").mock(
            return_value=httpx.Response(200, json=eth_stock_chart)
        )
        router.get(f"{COINGECKO_BASE_URL}/coins/ethereum/market_chart").mock(
            return_value=httpx.Response(200, json=eth_coin_fixture)
        )

        wl_id = client.post("/watchlists", json={"name": "ETH Test"}).json()["id"]

        r_stock = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "ETH"},
        )
        assert r_stock.status_code == 201
        assert r_stock.json()["watchlist_version"] == 2
        assert r_stock.json()["symbol"] == "ETH"

        r_crypto = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "crypto", "provider_id": "ethereum", "symbol": "ETH", "name": "Ethereum"},
        )
        assert r_crypto.status_code == 201
        assert r_crypto.json()["watchlist_version"] == 3

        dup_stock = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "eth"},
        )
        assert dup_stock.status_code == 409

        dup_crypto = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "crypto", "provider_id": "Ethereum"},
        )
        assert dup_crypto.status_code == 409


def test_brk_b_add_and_duplicate_brk_dash_b_rejected_and_displayed_as_brk_dot_b(
    tmp_path: Path,
) -> None:
    brk_b_fixture = load_fixture("yahoo_chart_brk_b.json")

    with make_client(tmp_path) as (client, _, router):
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/BRK-B").mock(
            return_value=httpx.Response(200, json=brk_b_fixture)
        )

        wl_id = client.post("/watchlists", json={"name": "Value"}).json()["id"]

        added = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "BRK.B"},
        )
        assert added.status_code == 201
        assert uuid.UUID(added.json()["id"]).version == 7
        assert added.json()["watchlist_id"] == wl_id
        assert added.json()["provider_id"] == "BRK-B"
        assert added.json()["symbol"] == "BRK.B"
        assert added.json()["name"] == "Berkshire Hathaway Inc."

        dup = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "BRK-B"},
        )
        assert dup.status_code == 409

        detail = client.get(f"/watchlists/{wl_id}")
        assert detail.status_code == 200
        item = detail.json()["items"][0]
        assert item["symbol"] == "BRK.B"
        assert item["provider_id"] == "BRK-B"
        assert item["latest_price"] == pytest.approx(590.88)
        assert item["previous_price"] == pytest.approx(589.1900024414062)
        assert item["daily_change_percent"] == pytest.approx(
            ((590.88 - 589.1900024414062) / 589.1900024414062) * 100.0
        )
        assert item["price_status"] == "ok"


def test_add_unknown_asset_returns_404_while_upstream_outage_returns_503(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/NOPE999").mock(
            return_value=httpx.Response(
                404,
                json={"chart": {"result": None, "error": {"code": "Not Found", "description": "No data"}}},
            )
        )
        router.get(f"{COINGECKO_BASE_URL}/coins/down-coin/market_chart").mock(
            side_effect=httpx.ReadTimeout("timeout")
        )

        wl_id = client.post("/watchlists", json={"name": "Errors"}).json()["id"]

        unknown = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "NOPE999"},
        )
        assert unknown.status_code == 404

        outage = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "crypto", "provider_id": "down-coin"},
        )
        assert outage.status_code == 503


def test_add_item_rejects_coingecko_200_corrupt_and_yahoo_200_server_error_with_503(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/BROKEN").mock(
            return_value=httpx.Response(
                200,
                json={"chart": {"result": None, "error": {"code": "Internal Server Error", "description": "upstream bug"}}},
            )
        )
        router.get(f"{COINGECKO_BASE_URL}/coins/bad-coin/market_chart").mock(
            return_value=httpx.Response(200, json={"prices": "corrupt"})
        )

        wl_id = client.post("/watchlists", json={"name": "Corrupt"}).json()["id"]

        r_stock = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "stock", "provider_id": "BROKEN"},
        )
        assert r_stock.status_code == 503

        r_crypto = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "crypto", "provider_id": "bad-coin"},
        )
        assert r_crypto.status_code == 503



def test_null_fields_never_coerced_to_zero_and_tiny_price_not_rounded(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        router.get(f"{COINGECKO_BASE_URL}/coins/micro-coin/market_chart").mock(
            return_value=httpx.Response(
                200,
                json={"prices": [[1798603400000, 0.00000042]]},
            )
        )

        wl_id = client.post("/watchlists", json={"name": "Tiny"}).json()["id"]
        added = client.post(
            f"/watchlists/{wl_id}/items",
            json={"asset_type": "crypto", "provider_id": "micro-coin"},
        )
        assert added.status_code == 201

        detail = client.get(f"/watchlists/{wl_id}")
        assert detail.status_code == 200
        item = detail.json()["items"][0]
        assert item["latest_price"] == 0.00000042
        assert item["previous_price"] is None
        assert item["previous_price_at"] is None
        assert item["daily_change_percent"] is None
        assert item["price_status"] == "partial"
        assert item["error_reason"] is not None


def test_openapi_json_matches_app_schema(tmp_path: Path) -> None:
    openapi_path = Path(__file__).resolve().parent.parent / "openapi.json"
    saved_schema = json.loads(openapi_path.read_text(encoding="utf-8"))
    with make_client(tmp_path) as (_, app, _):
        assert app.openapi() == saved_schema
