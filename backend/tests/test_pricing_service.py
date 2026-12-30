import json
import math
from pathlib import Path

import pytest

from app.models.assets import AssetType, PriceStatus
from app.services.pricing_service import (
    compute_daily_change_percent,
    format_stock_display_symbol,
    is_ticker_like_query,
    normalize_provider_id,
    normalize_yahoo_search_query,
    parse_coingecko_market_chart,
    parse_yahoo_chart,
)

FIXTURES_DIR = Path(__file__).parent / "fixtures"


def test_brk_b_normalization_preserves_foreign_exchange_suffixes() -> None:
    assert normalize_provider_id(AssetType.STOCK, "brk.b") == "BRK-B"
    assert normalize_provider_id(AssetType.STOCK, "BRK-B") == "BRK-B"
    assert format_stock_display_symbol("BRK-B") == "BRK.B"
    assert normalize_yahoo_search_query("brk.b") == "BRK-B"
    assert normalize_yahoo_search_query("Berkshire Hathaway") == "Berkshire Hathaway"

    assert normalize_provider_id(AssetType.STOCK, "VOD.L") == "VOD.L"
    assert format_stock_display_symbol("VOD.L") == "VOD.L"
    assert normalize_provider_id(AssetType.STOCK, "SHOP.TO") == "SHOP.TO"
    assert normalize_yahoo_search_query("SHOP.TO") == "SHOP.TO"

    assert normalize_provider_id(AssetType.CRYPTO, "Ethereum") == "ethereum"
    assert is_ticker_like_query("ETH") is True
    assert is_ticker_like_query("BRK.B") is True
    assert is_ticker_like_query("Apple Inc") is False

    for bad in ["", "   ", "../etc", "AAPL/foo", "AAPL?x=1", "a..b"]:
        with pytest.raises(ValueError):
            normalize_provider_id(AssetType.STOCK, bad)


def test_parse_real_yahoo_brk_b_fixture_ignores_5d_chart_previous_close() -> None:
    payload = json.loads((FIXTURES_DIR / "yahoo_chart_brk_b.json").read_text())

    quote, meta = parse_yahoo_chart(payload)

    assert quote.price_status == PriceStatus.OK
    assert quote.error_reason is None
    assert quote.latest_price == pytest.approx(590.88)
    assert quote.previous_price == pytest.approx(589.1900024414062)
    assert quote.previous_price != pytest.approx(577.74)
    expected_pct = ((590.88 - 589.1900024414062) / 589.1900024414062) * 100.0
    assert quote.daily_change_percent == pytest.approx(expected_pct)
    assert quote.latest_price_at is not None and quote.latest_price_at.endswith("Z")
    assert quote.previous_price_at is not None and quote.previous_price_at.endswith("Z")
    assert meta["symbol"] == "BRK.B"
    assert meta["name"] == "Berkshire Hathaway Inc."
    assert meta["exchange_or_market"] == "NYSE"


def test_yahoo_duplicate_same_day_bars_still_compare_against_previous_day() -> None:
    # Mon Dec 28 14:30 UTC (9:30 EST) and two Tue Dec 29 bars (open + intraday)
    payload = {
        "chart": {
            "result": [
                {
                    "meta": {
                        "symbol": "AAPL",
                        "exchangeTimezoneName": "America/New_York",
                        "regularMarketTime": 1798570800,  # 2026-12-29T19:00:00Z (14:00 EST)
                        "regularMarketPrice": 210.0,
                        "chartPreviousClose": 180.0,
                    },
                    "timestamp": [
                        1798468200,  # 2026-12-28T14:30:00Z
                        1798554600,  # 2026-12-29T14:30:00Z
                        1798569000,  # 2026-12-29T18:30:00Z (duplicate day)
                    ],
                    "indicators": {"quote": [{"close": [200.0, 209.0, 209.5]}]},
                }
            ],
            "error": None,
        }
    }

    quote, _ = parse_yahoo_chart(payload)

    assert quote.price_status == PriceStatus.OK
    assert quote.latest_price == 210.0
    assert quote.previous_price == 200.0
    assert quote.daily_change_percent == pytest.approx(5.0)


def test_yahoo_missing_previous_day_returns_partial_not_zero() -> None:
    payload = {
        "chart": {
            "result": [
                {
                    "meta": {
                        "symbol": "NEWCO",
                        "regularMarketTime": 1798578000,
                        "regularMarketPrice": 42.5,
                        "chartPreviousClose": 10.0,
                    },
                    "timestamp": [1798554600],
                    "indicators": {"quote": [{"close": [42.5]}]},
                }
            ],
            "error": None,
        }
    }

    quote, _ = parse_yahoo_chart(payload)

    assert quote.price_status == PriceStatus.PARTIAL
    assert quote.latest_price == 42.5
    assert quote.latest_price_at is not None
    assert quote.previous_price is None
    assert quote.previous_price_at is None
    assert quote.daily_change_percent is None
    assert quote.error_reason is not None


def test_yahoo_handles_null_nan_string_and_zero_previous_close_safely() -> None:
    payload = {
        "chart": {
            "result": [
                {
                    "meta": {"symbol": "WEIRD", "exchangeTimezoneName": "UTC"},
                    "timestamp": [1798300000, 1798386400, 1798472800, 1798559200],
                    "indicators": {
                        "quote": [{"close": [None, math.nan, "not-a-number", 0.0]}]
                    },
                }
            ],
            "error": None,
        }
    }
    quote_one, _ = parse_yahoo_chart(payload)
    assert quote_one.price_status == PriceStatus.PARTIAL
    assert quote_one.latest_price == 0.0
    assert quote_one.daily_change_percent is None

    payload_zero_prev = {
        "chart": {
            "result": [
                {
                    "meta": {"symbol": "ZERO", "exchangeTimezoneName": "UTC"},
                    "timestamp": [1798472800, 1798559200],
                    "indicators": {"quote": [{"close": [0.0, 100.0]}]},
                }
            ],
            "error": None,
        }
    }
    quote_zero, _ = parse_yahoo_chart(payload_zero_prev)
    assert quote_zero.price_status == PriceStatus.PARTIAL
    assert quote_zero.latest_price == 100.0
    assert quote_zero.previous_price == 0.0
    assert quote_zero.daily_change_percent is None
    assert compute_daily_change_percent(100.0, 0.0) is None


def test_parse_real_coingecko_ethereum_fixture() -> None:
    payload = json.loads((FIXTURES_DIR / "coingecko_market_chart_ethereum.json").read_text())

    quote = parse_coingecko_market_chart(payload)

    assert quote.price_status == PriceStatus.OK
    assert quote.error_reason is None
    assert quote.previous_price == pytest.approx(payload["prices"][0][1])
    assert quote.latest_price == pytest.approx(payload["prices"][-1][1])
    expected_pct = ((quote.latest_price - quote.previous_price) / quote.previous_price) * 100.0
    assert quote.daily_change_percent == pytest.approx(expected_pct)
    assert quote.latest_price_at is not None and quote.latest_price_at.endswith("Z")
    assert quote.previous_price_at is not None and quote.previous_price_at.endswith("Z")


def test_coingecko_single_point_returns_partial_never_zero_change() -> None:
    payload = {"prices": [[1798603400000, 1538.21]]}

    quote = parse_coingecko_market_chart(payload)

    assert quote.price_status == PriceStatus.PARTIAL
    assert quote.latest_price == 1538.21
    assert quote.previous_price is None
    assert quote.previous_price_at is None
    assert quote.daily_change_percent is None
    assert quote.error_reason is not None


def test_sub_cent_and_high_price_precision_preserved() -> None:
    coin_payload = {
        "prices": [
            [1798517000000, 0.00000040],
            [1798603400000, 0.00000042],
        ]
    }
    coin_quote = parse_coingecko_market_chart(coin_payload)
    assert coin_quote.latest_price == 0.00000042
    assert coin_quote.previous_price == 0.00000040
    assert coin_quote.daily_change_percent == pytest.approx(5.0)

    stock_payload = {
        "chart": {
            "result": [
                {
                    "meta": {"symbol": "BRK-A", "exchangeTimezoneName": "America/New_York"},
                    "timestamp": [1798468200, 1798554600],
                    "indicators": {"quote": [{"close": [690000.0, 700000.0]}]},
                }
            ]
        }
    }
    stock_quote, meta = parse_yahoo_chart(stock_payload)
    assert meta["symbol"] == "BRK.A"
    assert stock_quote.latest_price == 700000.0
    assert stock_quote.previous_price == 690000.0


def test_yahoo_and_coingecko_reject_out_of_range_timestamps_and_huge_ints() -> None:
    yahoo_bad = {
        "chart": {
            "result": [
                {
                    "meta": {
                        "symbol": "ODD",
                        "exchangeTimezoneName": "UTC",
                        "regularMarketTime": 1e20,
                        "regularMarketPrice": 10**400,
                    },
                    "timestamp": [1798554600000, 1e20, 10**400],
                    "indicators": {"quote": [{"close": [100.0, 10**400, 200.0]}]},
                }
            ],
            "error": None,
        }
    }
    yq, _ = parse_yahoo_chart(yahoo_bad)
    assert yq.price_status == PriceStatus.UNAVAILABLE
    assert yq.latest_price is None

    cg_bad = {"prices": [[1e16, 100.0], [1e20, 200.0], [10**400, 10**400]]}
    cq = parse_coingecko_market_chart(cg_bad)
    assert cq.price_status == PriceStatus.UNAVAILABLE
    assert cq.latest_price is None


def test_yahoo_malformed_exchange_timezone_falls_back_to_utc() -> None:
    for bad_tz in ("/UTC", "../etc/passwd", "America/New_York/"):
        payload = {
            "chart": {
                "result": [
                    {
                        "meta": {"symbol": "AAPL", "exchangeTimezoneName": bad_tz},
                        "timestamp": [1798468200, 1798554600],
                        "indicators": {"quote": [{"close": [100.0, 105.0]}]},
                    }
                ],
                "error": None,
            }
        }
        quote, _ = parse_yahoo_chart(payload)
        assert quote.price_status == PriceStatus.OK
        assert quote.daily_change_percent == pytest.approx(5.0)


def test_yahoo_out_of_order_same_day_bars_keep_latest_timestamp() -> None:
    payload = {
        "chart": {
            "result": [
                {
                    "meta": {
                        "symbol": "AAPL",
                        "exchangeTimezoneName": "America/New_York",
                        "regularMarketTime": 1798554600,  # older than 1798569000
                        "regularMarketPrice": 205.0,
                    },
                    "timestamp": [
                        1798468200,  # 2026-12-28 14:30Z
                        1798569000,  # 2026-12-29 18:30Z (later)
                        1798554600,  # 2026-12-29 14:30Z (earlier, out of order)
                    ],
                    "indicators": {"quote": [{"close": [200.0, 215.0, 205.0]}]},
                }
            ],
            "error": None,
        }
    }
    quote, _ = parse_yahoo_chart(payload)
    assert quote.price_status == PriceStatus.OK
    assert quote.latest_price == 215.0
    assert quote.previous_price == 200.0
    assert quote.daily_change_percent == pytest.approx(7.5)

