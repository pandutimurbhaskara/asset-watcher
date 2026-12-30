import asyncio

import httpx
import pytest
import respx

from app.repositories.coingecko_client import CoinGeckoClient
from app.repositories.yahoo_client import (
    UpstreamAssetNotFoundError,
    UpstreamUnavailableError,
    YahooClient,
    parse_retry_after,
)


def test_yahoo_client_retries_once_on_html_429_and_counts_requests() -> None:
    counts = {"yahoo": 0, "coingecko": 0}

    async def run() -> None:
        with respx.mock(assert_all_mocked=True) as router:
            route = router.get(
                "https://yahoo.test/v8/finance/chart/BRK-B",
                params={"interval": "1d", "range": "5d"},
            ).mock(
                side_effect=[
                    httpx.Response(
                        429,
                        text="Too Many Requests",
                        headers={"Content-Type": "text/html"},
                    ),
                    httpx.Response(200, json={"chart": {"result": [{"meta": {"symbol": "BRK-B"}}], "error": None}}),
                ]
            )
            async with httpx.AsyncClient() as http_client:
                client = YahooClient(
                    http_client=http_client,
                    base_url="https://yahoo.test",
                    retry_backoff_seconds=0.0,
                    request_counter=counts,
                )
                data = await client.fetch_chart("BRK-B")

            assert data["chart"]["result"][0]["meta"]["symbol"] == "BRK-B"
            assert route.call_count == 2
            assert counts["yahoo"] == 2
            req_headers = route.calls[0].request.headers
            assert req_headers["user-agent"] == "Mozilla/5.0"
            assert req_headers["accept"] == "application/json"

    asyncio.run(run())


def test_yahoo_client_classifies_not_found_vs_unavailable_and_bad_json() -> None:
    async def run() -> None:
        with respx.mock(assert_all_mocked=True) as router:
            router.get("https://yahoo.test/v8/finance/chart/NOPE").mock(
                return_value=httpx.Response(
                    404,
                    json={"chart": {"result": None, "error": {"code": "Not Found", "description": "No data"}}},
                )
            )
            router.get("https://yahoo.test/v8/finance/chart/BADJSON").mock(
                return_value=httpx.Response(200, text="<html>broken</html>")
            )
            router.get("https://yahoo.test/v8/finance/chart/TIMEOUT").mock(
                side_effect=httpx.ReadTimeout("timed out")
            )

            async with httpx.AsyncClient() as http_client:
                client = YahooClient(
                    http_client=http_client,
                    base_url="https://yahoo.test",
                    retry_backoff_seconds=0.0,
                )
                with pytest.raises(UpstreamAssetNotFoundError):
                    await client.fetch_chart("NOPE")
                with pytest.raises(UpstreamUnavailableError):
                    await client.fetch_chart("BADJSON")
                with pytest.raises(UpstreamUnavailableError):
                    await client.fetch_chart("TIMEOUT")

    asyncio.run(run())


def test_coingecko_client_classifies_404_and_exhausted_429() -> None:
    counts = {"yahoo": 0, "coingecko": 0}

    async def run() -> None:
        with respx.mock(assert_all_mocked=True) as router:
            router.get("https://cg.test/coins/unknown-coin/market_chart").mock(
                return_value=httpx.Response(404, json={"error": "coin not found"})
            )
            router.get("https://cg.test/coins/ethereum/market_chart").mock(
                return_value=httpx.Response(429, text="rate limited")
            )

            async with httpx.AsyncClient() as http_client:
                client = CoinGeckoClient(
                    http_client=http_client,
                    base_url="https://cg.test",
                    retry_backoff_seconds=0.0,
                    request_counter=counts,
                )
                with pytest.raises(UpstreamAssetNotFoundError):
                    await client.fetch_market_chart("unknown-coin")
                with pytest.raises(UpstreamUnavailableError, match="429"):
                    await client.fetch_market_chart("ethereum")

            assert counts["coingecko"] == 3  # 1 (404) + 2 (429 + 1 retry)

    asyncio.run(run())


def test_clients_classify_http_200_error_corrupt_payloads_and_invalid_url() -> None:
    async def run() -> None:
        with respx.mock(assert_all_mocked=True) as router:
            router.get("https://yahoo.test/v8/finance/chart/ERR500").mock(
                return_value=httpx.Response(
                    200,
                    json={"chart": {"result": None, "error": {"code": "Internal Server Error", "description": "boom"}}},
                )
            )
            router.get("https://yahoo.test/v8/finance/chart/EMPTY").mock(
                return_value=httpx.Response(200, json={})
            )
            router.get("https://cg.test/coins/ghost/market_chart").mock(
                return_value=httpx.Response(200, json={"error": "coin not found"})
            )
            router.get("https://cg.test/coins/corrupt/market_chart").mock(
                return_value=httpx.Response(200, json={"prices": "corrupt"})
            )

            async with httpx.AsyncClient() as http_client:
                y_client = YahooClient(http_client=http_client, base_url="https://yahoo.test", retry_backoff_seconds=0.0)
                c_client = CoinGeckoClient(http_client=http_client, base_url="https://cg.test", retry_backoff_seconds=0.0)

                with pytest.raises(UpstreamUnavailableError):
                    await y_client.fetch_chart("ERR500")
                with pytest.raises(UpstreamUnavailableError):
                    await y_client.fetch_chart("EMPTY")
                with pytest.raises(UpstreamAssetNotFoundError):
                    await c_client.fetch_market_chart("ghost")
                with pytest.raises(UpstreamUnavailableError):
                    await c_client.fetch_market_chart("corrupt")

                bad_y = YahooClient(http_client=http_client, base_url="http://[::1", retry_backoff_seconds=0.0)
                bad_c = CoinGeckoClient(http_client=http_client, base_url="http://[::1", retry_backoff_seconds=0.0)
                with pytest.raises(UpstreamUnavailableError):
                    await bad_y.fetch_chart("AAPL")
                with pytest.raises(UpstreamUnavailableError):
                    await bad_c.fetch_market_chart("ethereum")

    asyncio.run(run())


def test_parse_retry_after_rejects_nan_and_clients_reject_3xx() -> None:
    assert parse_retry_after("nan", 0.5) == 0.5
    assert parse_retry_after("inf", 0.5) == 0.5
    assert parse_retry_after("1.25", 0.5) == 1.25

    async def run() -> None:
        with respx.mock(assert_all_mocked=True) as router:
            router.get("https://yahoo.test/v8/finance/chart/REDIR").mock(
                return_value=httpx.Response(302, headers={"Location": "https://other.test"})
            )
            router.get("https://cg.test/coins/redir/market_chart").mock(
                return_value=httpx.Response(301, headers={"Location": "https://other.test"})
            )
            async with httpx.AsyncClient() as http_client:
                y_client = YahooClient(http_client=http_client, base_url="https://yahoo.test", retry_backoff_seconds=0.0)
                c_client = CoinGeckoClient(http_client=http_client, base_url="https://cg.test", retry_backoff_seconds=0.0)
                with pytest.raises(UpstreamUnavailableError, match="HTTP 302"):
                    await y_client.fetch_chart("REDIR")
                with pytest.raises(UpstreamUnavailableError, match="HTTP 301"):
                    await c_client.fetch_market_chart("redir")

    asyncio.run(run())

