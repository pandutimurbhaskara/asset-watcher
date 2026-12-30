from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient
import respx

from app.config import Settings
from app.main import create_app

FIXTURES_DIR = Path(__file__).parent / "fixtures"
YAHOO_BASE_URL = "https://yahoo.mock"
COINGECKO_BASE_URL = "https://coingecko.mock"


def load_fixture(filename: str) -> dict[str, Any]:
    return json.loads((FIXTURES_DIR / filename).read_text(encoding="utf-8"))


def make_yahoo_chart_payload(
    symbol: str,
    prev_close: float,
    latest_close: float,
    name: str | None = None,
    exchange: str = "NASDAQ",
    instrument_type: str = "EQUITY",
) -> dict[str, Any]:
    return {
        "chart": {
            "result": [
                {
                    "meta": {
                        "symbol": symbol,
                        "longName": name or f"{symbol} Corp.",
                        "fullExchangeName": exchange,
                        "instrumentType": instrument_type,
                        "exchangeTimezoneName": "America/New_York",
                        "regularMarketTime": 1798578000,
                        "regularMarketPrice": latest_close,
                        "chartPreviousClose": prev_close * 0.9,
                    },
                    "timestamp": [1798468200, 1798554600],
                    "indicators": {"quote": [{"close": [prev_close, latest_close]}]},
                }
            ],
            "error": None,
        }
    }


def make_coingecko_chart_payload(
    prev_price: float,
    latest_price: float,
) -> dict[str, Any]:
    return {
        "prices": [
            [1798517000000, prev_price],
            [1798603400000, latest_price],
        ]
    }


@contextmanager
def make_client(
    tmp_path: Path,
    *,
    cache_ttl_seconds: float = 0.0,
    retry_backoff_seconds: float = 0.0,
    yahoo_base_url: str = YAHOO_BASE_URL,
    coingecko_base_url: str = COINGECKO_BASE_URL,
) -> Iterator[tuple[TestClient, FastAPI, respx.MockRouter]]:
    settings = Settings(
        yahoo_base_url=yahoo_base_url,
        coingecko_base_url=coingecko_base_url,
        db_path=str(tmp_path / "test.db"),
        cache_ttl_seconds=cache_ttl_seconds,
        retry_backoff_seconds=retry_backoff_seconds,
    )
    app = create_app(settings)
    with respx.mock(assert_all_mocked=True, assert_all_called=False) as router:
        router.route(host="testserver").pass_through()
        with TestClient(app) as client:
            yield client, app, router
