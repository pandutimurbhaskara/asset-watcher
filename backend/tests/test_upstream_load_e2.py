import asyncio
import logging
from pathlib import Path

import httpx
import pytest
import respx

from app.config import Settings
from app.main import create_app
from tests.conftest import (
    COINGECKO_BASE_URL,
    YAHOO_BASE_URL,
    make_client,
    make_coingecko_chart_payload,
    make_yahoo_chart_payload,
)


def _seed_20_stocks_and_10_coins(app) -> tuple[str, list[str], list[str]]:
    repo = app.state.watchlist_repo
    wl = repo.create_watchlist("Big Watchlist")
    stocks = [f"STK{i:02d}" for i in range(1, 21)]
    coins = [f"coin-{i:02d}" for i in range(1, 11)]
    for sym in stocks:
        repo.add_item(wl.id, "stock", sym, sym, f"Stock {sym}", "NASDAQ")
    for cid in coins:
        repo.add_item(wl.id, "crypto", cid, cid.upper(), f"Coin {cid}", "Crypto")
    return wl.id, stocks, coins


def test_e2_20_stocks_and_10_coins_first_open_vs_immediate_second_open(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with make_client(tmp_path, cache_ttl_seconds=60.0) as (client, app, router):
        svc_logger = logging.getLogger("app.services.watchlist_service")
        assert svc_logger.getEffectiveLevel() <= logging.INFO
        assert logging.getLogger("app").handlers

        wl_id, stocks, coins = _seed_20_stocks_and_10_coins(app)
        for idx, sym in enumerate(stocks, start=1):
            router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/{sym}").mock(
                return_value=httpx.Response(
                    200, json=make_yahoo_chart_payload(sym, 100.0 + idx, 102.0 + idx)
                )
            )
        for idx, cid in enumerate(coins, start=1):
            router.get(f"{COINGECKO_BASE_URL}/coins/{cid}/market_chart").mock(
                return_value=httpx.Response(
                    200, json=make_coingecko_chart_payload(1.0 * idx, 1.05 * idx)
                )
            )

        caplog.clear()
        open1 = client.get(f"/watchlists/{wl_id}")
        assert open1.status_code == 200
        body1 = open1.json()
        assert len(body1["items"]) == 30
        assert all(item["price_status"] == "ok" for item in body1["items"])
        assert app.state.request_counter == {"yahoo": 20, "coingecko": 10}
        assert (
            f"watchlist_detail id={wl_id} items=30 yahoo_requests=20 coingecko_requests=10"
            in caplog.text
        )

        caplog.clear()
        open2 = client.get(f"/watchlists/{wl_id}")
        assert open2.status_code == 200
        body2 = open2.json()
        assert len(body2["items"]) == 30
        assert all(item["price_status"] == "ok" for item in body2["items"])
        assert app.state.request_counter == {"yahoo": 20, "coingecko": 10}
        assert (
            f"watchlist_detail id={wl_id} items=30 yahoo_requests=0 coingecko_requests=0"
            in caplog.text
        )


def test_e2_concurrent_opens_deduplicate_inflight_requests(tmp_path: Path) -> None:
    async def run() -> None:
        settings = Settings(
            yahoo_base_url=YAHOO_BASE_URL,
            coingecko_base_url=COINGECKO_BASE_URL,
            db_path=str(tmp_path / "concurrent.db"),
            cache_ttl_seconds=60.0,
            retry_backoff_seconds=0.0,
        )
        app = create_app(settings)

        with respx.mock(assert_all_mocked=True) as router:
            async with app.router.lifespan_context(app):
                repo = app.state.watchlist_repo
                wl = repo.create_watchlist("Concurrent")
                stocks = ["AAPL", "MSFT", "NVDA"]
                coins = ["bitcoin", "ethereum"]
                for sym in stocks:
                    repo.add_item(wl.id, "stock", sym, sym, sym, "NASDAQ")
                    router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/{sym}").mock(
                        return_value=httpx.Response(
                            200, json=make_yahoo_chart_payload(sym, 100.0, 101.0)
                        )
                    )
                for cid in coins:
                    repo.add_item(wl.id, "crypto", cid, cid.upper(), cid, "Crypto")
                    router.get(f"{COINGECKO_BASE_URL}/coins/{cid}/market_chart").mock(
                        return_value=httpx.Response(
                            200, json=make_coingecko_chart_payload(10.0, 11.0)
                        )
                    )

                async with httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=app),
                    base_url="http://test",
                ) as async_client:
                    responses = await asyncio.gather(
                        async_client.get(f"/watchlists/{wl.id}"),
                        async_client.get(f"/watchlists/{wl.id}"),
                        async_client.get(f"/watchlists/{wl.id}"),
                    )

                assert all(r.status_code == 200 for r in responses)
                assert app.state.request_counter == {"yahoo": 3, "coingecko": 2}

    asyncio.run(run())


def test_e2_failed_item_is_not_cached_and_recovers_on_next_open(
    tmp_path: Path,
) -> None:
    with make_client(tmp_path, cache_ttl_seconds=60.0) as (client, app, router):
        wl_id, stocks, coins = _seed_20_stocks_and_10_coins(app)
        for sym in stocks:
            router.get(f"{YAHOO_BASE_URL}/v8/finance/chart/{sym}").mock(
                return_value=httpx.Response(200, json=make_yahoo_chart_payload(sym, 50.0, 52.0))
            )
        for cid in coins[:-1]:
            router.get(f"{COINGECKO_BASE_URL}/coins/{cid}/market_chart").mock(
                return_value=httpx.Response(200, json=make_coingecko_chart_payload(5.0, 5.5))
            )
        flaky_coin = coins[-1]
        flaky_route = router.get(
            f"{COINGECKO_BASE_URL}/coins/{flaky_coin}/market_chart"
        ).mock(return_value=httpx.Response(429, text="rate limited"))

        open1 = client.get(f"/watchlists/{wl_id}")
        assert open1.status_code == 200
        body1 = open1.json()
        ok_count = sum(1 for i in body1["items"] if i["price_status"] == "ok")
        unavail_count = sum(1 for i in body1["items"] if i["price_status"] == "unavailable")
        assert (ok_count, unavail_count) == (29, 1)
        assert body1["provider_statuses"]["coingecko"]["ok"] is False
        after_open1 = dict(app.state.request_counter)
        assert after_open1["yahoo"] == 20
        assert after_open1["coingecko"] == 11  # 9 ok + 2 attempts (1 initial + 1 retry) for flaky coin

        # Flaky coin recovers; second open should ONLY fetch that 1 coin
        flaky_route.mock(
            return_value=httpx.Response(200, json=make_coingecko_chart_payload(5.0, 6.0))
        )
        open2 = client.get(f"/watchlists/{wl_id}")
        assert open2.status_code == 200
        body2 = open2.json()
        assert all(i["price_status"] == "ok" for i in body2["items"])
        assert body2["provider_statuses"]["coingecko"] == {"ok": True, "error": None}
        assert app.state.request_counter["yahoo"] == after_open1["yahoo"]
        assert app.state.request_counter["coingecko"] == after_open1["coingecko"] + 1
