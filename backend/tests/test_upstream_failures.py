from pathlib import Path

import httpx
import pytest

from tests.conftest import (
    COINGECKO_BASE_URL,
    YAHOO_BASE_URL,
    load_fixture,
    make_client,
)


def _seed_stock_and_crypto(app) -> int:
    repo = app.state.watchlist_repo
    wl = repo.create_watchlist("Mixed")
    repo.add_item(wl.id, "stock", "BRK-B", "BRK.B", "Berkshire Hathaway Inc.", "NYSE")
    repo.add_item(wl.id, "crypto", "ethereum", "ETH", "Ethereum", "Rank #2")
    return wl.id


def test_yahoo_failure_returns_full_watchlist_with_crypto_prices_and_stock_nulls(
    tmp_path: Path,
) -> None:
    eth_fixture = load_fixture("coingecko_market_chart_ethereum.json")

    with make_client(tmp_path) as (client, app, router):
        wl_id = _seed_stock_and_crypto(app)
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/BRK-B").mock(
            side_effect=httpx.ConnectError("connection refused")
        )
        router.get(f"{COINGECKO_BASE_URL}/coins/ethereum/market_chart").mock(
            return_value=httpx.Response(200, json=eth_fixture)
        )

        resp = client.get(f"/watchlists/{wl_id}")

    assert resp.status_code == 200
    body = resp.json()
    assert body["provider_statuses"]["yahoo"]["ok"] is False
    assert body["provider_statuses"]["yahoo"]["error"]
    assert body["provider_statuses"]["coingecko"] == {"ok": True, "error": None}
    assert len(body["items"]) == 2

    stock, crypto = body["items"]
    assert stock["symbol"] == "BRK.B"
    assert stock["price_status"] == "unavailable"
    assert stock["latest_price"] is None
    assert stock["latest_price_at"] is None
    assert stock["previous_price"] is None
    assert stock["previous_price_at"] is None
    assert stock["daily_change_percent"] is None
    assert stock["error_reason"]

    assert crypto["symbol"] == "ETH"
    assert crypto["price_status"] == "ok"
    assert crypto["latest_price"] == pytest.approx(eth_fixture["prices"][-1][1])
    assert crypto["latest_price_at"] is not None
    assert crypto["previous_price"] == pytest.approx(eth_fixture["prices"][0][1])
    assert crypto["previous_price_at"] is not None
    assert crypto["daily_change_percent"] is not None
    assert crypto["error_reason"] is None


def test_coingecko_failure_returns_full_watchlist_with_stock_prices_and_crypto_nulls(
    tmp_path: Path,
) -> None:
    brk_b_fixture = load_fixture("yahoo_chart_brk_b.json")

    with make_client(tmp_path) as (client, app, router):
        wl_id = _seed_stock_and_crypto(app)
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/BRK-B").mock(
            return_value=httpx.Response(200, json=brk_b_fixture)
        )
        router.get(f"{COINGECKO_BASE_URL}/coins/ethereum/market_chart").mock(
            return_value=httpx.Response(429, text="Rate limit exceeded")
        )

        resp = client.get(f"/watchlists/{wl_id}")

    assert resp.status_code == 200
    body = resp.json()
    assert body["provider_statuses"]["yahoo"] == {"ok": True, "error": None}
    assert body["provider_statuses"]["coingecko"]["ok"] is False
    assert "429" in body["provider_statuses"]["coingecko"]["error"]
    assert len(body["items"]) == 2

    stock, crypto = body["items"]
    assert stock["price_status"] == "ok"
    assert stock["latest_price"] == pytest.approx(590.88)
    assert stock["daily_change_percent"] is not None

    assert crypto["price_status"] == "unavailable"
    assert crypto["latest_price"] is None
    assert crypto["previous_price"] is None
    assert crypto["daily_change_percent"] is None
    assert "429" in crypto["error_reason"]


def test_both_providers_failing_never_looks_like_empty_watchlist(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, app, router):
        wl_id = _seed_stock_and_crypto(app)
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/BRK-B").mock(
            return_value=httpx.Response(503, text="service unavailable")
        )
        router.get(f"{COINGECKO_BASE_URL}/coins/ethereum/market_chart").mock(
            side_effect=httpx.ReadTimeout("timed out")
        )

        resp = client.get(f"/watchlists/{wl_id}")

    assert resp.status_code == 200
    body = resp.json()
    assert len(body["items"]) == 2
    assert body["provider_statuses"]["yahoo"]["ok"] is False
    assert body["provider_statuses"]["coingecko"]["ok"] is False
    for item in body["items"]:
        assert item["price_status"] == "unavailable"
        assert item["latest_price"] is None
        assert item["previous_price"] is None
        assert item["daily_change_percent"] is None
        assert item["error_reason"]


def test_yahoo_html_429_and_malformed_json_do_not_500(tmp_path: Path) -> None:
    with make_client(tmp_path) as (client, app, router):
        wl_id = _seed_stock_and_crypto(app)
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/BRK-B").mock(
            return_value=httpx.Response(
                429,
                text="Too Many Requests",
                headers={"Content-Type": "text/html"},
            )
        )
        router.get(f"{COINGECKO_BASE_URL}/coins/ethereum/market_chart").mock(
            return_value=httpx.Response(200, json={"prices": "corrupt"})
        )

        resp = client.get(f"/watchlists/{wl_id}")

    assert resp.status_code == 200
    body = resp.json()
    assert len(body["items"]) == 2
    stock, crypto = body["items"]
    assert stock["price_status"] == "unavailable"
    assert "429" in stock["error_reason"]
    assert crypto["price_status"] == "unavailable"
    assert crypto["error_reason"]
