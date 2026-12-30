from pathlib import Path

import httpx

from tests.conftest import (
    COINGECKO_BASE_URL,
    YAHOO_BASE_URL,
    load_fixture,
    make_client,
    make_yahoo_chart_payload,
)


def test_search_merges_stocks_and_crypto_and_filters_yahoo_non_equities(
    tmp_path: Path,
) -> None:
    yahoo_eth_search = load_fixture("yahoo_search_eth.json")
    yahoo_eth_chart = make_yahoo_chart_payload(
        symbol="ETH",
        prev_close=14.82,
        latest_close=14.64,
        name="Grayscale Ethereum Mini Trust ETF",
        exchange="NYSEArca",
        instrument_type="ETF",
    )

    with make_client(tmp_path) as (client, _, router):
        router.get(f"{YAHOO_BASE_URL}/v1/finance/search").mock(
            return_value=httpx.Response(200, json=yahoo_eth_search)
        )
        router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/ETH").mock(
            return_value=httpx.Response(200, json=yahoo_eth_chart)
        )
        router.get(f"{COINGECKO_BASE_URL}/search").mock(
            return_value=httpx.Response(
                200,
                json={
                    "coins": [
                        {
                            "id": "ethereum",
                            "name": "Ethereum",
                            "symbol": "ETH",
                            "market_cap_rank": 2,
                        }
                    ]
                },
            )
        )

        resp = client.get("/search", params={"q": "ETH"})

    assert resp.status_code == 200
    body = resp.json()
    assert body["provider_statuses"]["yahoo"] == {"ok": True, "error": None}
    assert body["provider_statuses"]["coingecko"] == {"ok": True, "error": None}

    results = body["results"]
    assert all(r["provider_id"] != "ETH-USD" for r in results)
    assert all(r["provider_id"] != "ETH=F" for r in results)

    stock = next(r for r in results if r["asset_type"] == "stock")
    crypto = next(r for r in results if r["asset_type"] == "crypto")
    assert stock["provider_id"] == "ETH"
    assert stock["symbol"] == "ETH"
    assert stock["exchange_or_market"] == "NYSEArca"
    assert crypto["provider_id"] == "ethereum"
    assert crypto["symbol"] == "ETH"
    assert crypto["exchange_or_market"] == "Rank #2"


def test_search_brk_b_normalizes_upstream_query_and_returns_brk_dot_b(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        yahoo_route = router.get(
            f"{YAHOO_BASE_URL}/v1/finance/search",
            params={"q": "BRK-B", "quotesCount": "10", "newsCount": "0"},
        ).mock(
            return_value=httpx.Response(
                200,
                json={
                    "quotes": [
                        {
                            "symbol": "BRK-B",
                            "quoteType": "EQUITY",
                            "longname": "Berkshire Hathaway Inc.",
                            "exchDisp": "NYSE",
                        }
                    ]
                },
            )
        )
        router.get(f"{COINGECKO_BASE_URL}/search").mock(
            return_value=httpx.Response(200, json={"coins": []})
        )

        resp = client.get("/search", params={"q": "BRK.B"})

    assert resp.status_code == 200
    assert yahoo_route.called
    items = resp.json()["results"]
    assert len(items) == 1
    assert items[0] == {
        "asset_type": "stock",
        "provider_id": "BRK-B",
        "symbol": "BRK.B",
        "name": "Berkshire Hathaway Inc.",
        "exchange_or_market": "NYSE",
    }


def test_search_partial_provider_failure_returns_healthy_provider_results(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path) as (client, _, router):
        router.get(f"{YAHOO_BASE_URL}/v1/finance/search").mock(
            return_value=httpx.Response(500, text="server error")
        )
        router.get(f"{COINGECKO_BASE_URL}/search").mock(
            return_value=httpx.Response(
                200,
                json={
                    "coins": [
                        {
                            "id": "bitcoin",
                            "name": "Bitcoin",
                            "symbol": "BTC",
                            "market_cap_rank": 1,
                        }
                    ]
                },
            )
        )

        resp = client.get("/search", params={"q": "btc"})

    assert resp.status_code == 200
    body = resp.json()
    assert body["provider_statuses"]["yahoo"]["ok"] is False
    assert body["provider_statuses"]["yahoo"]["error"] is not None
    assert body["provider_statuses"]["coingecko"] == {"ok": True, "error": None}
    assert len(body["results"]) == 1
    assert body["results"][0]["provider_id"] == "bitcoin"


def test_search_rejects_blank_query(tmp_path: Path) -> None:
    with make_client(tmp_path) as (client, _, _):
        resp = client.get("/search", params={"q": "   "})
    assert resp.status_code == 422


def test_search_404_marks_provider_unhealthy(tmp_path: Path) -> None:
    with make_client(tmp_path) as (client, _, router):
        router.get(f"{YAHOO_BASE_URL}/v1/finance/search").mock(
            return_value=httpx.Response(404, text="not found")
        )
        router.get(f"{COINGECKO_BASE_URL}/search").mock(
            return_value=httpx.Response(404, text="not found")
        )

        resp = client.get("/search", params={"q": "AAPL"})

    assert resp.status_code == 200
    body = resp.json()
    assert body["results"] == []
    assert body["provider_statuses"]["yahoo"]["ok"] is False
    assert body["provider_statuses"]["coingecko"]["ok"] is False


def test_search_ignores_zero_market_cap_rank(tmp_path: Path) -> None:
    with make_client(tmp_path) as (client, _, router):
        router.get(f"{YAHOO_BASE_URL}/v1/finance/search").mock(
            return_value=httpx.Response(200, json={"quotes": []})
        )
        router.get(f"{COINGECKO_BASE_URL}/search").mock(
            return_value=httpx.Response(
                200,
                json={
                    "coins": [
                        {"id": "new-coin", "name": "New Coin", "symbol": "NEW", "market_cap_rank": 0}
                    ]
                },
            )
        )

        resp = client.get("/search", params={"q": "new coin"})

    assert resp.status_code == 200
    assert resp.json()["results"][0]["exchange_or_market"] == "Crypto"

