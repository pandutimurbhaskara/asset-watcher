from __future__ import annotations

from datetime import date, datetime, timezone
import math
import re
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.models.assets import AssetType, PriceQuote, PriceStatus

DOT_CLASS_RE = re.compile(r"^[A-Z]{1,5}\.[AB]$")
DASH_CLASS_RE = re.compile(r"^[A-Z]{1,5}-[AB]$")
TICKER_QUERY_RE = re.compile(r"^[A-Za-z]{1,5}([.-][AaBb])?$")
SAFE_PROVIDER_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")


def normalize_provider_id(asset_type: AssetType, raw: str) -> str:
    cleaned = raw.strip()
    if not cleaned or ".." in cleaned or not SAFE_PROVIDER_ID_RE.match(cleaned):
        raise ValueError(f"Invalid provider_id: {raw!r}")
    if asset_type == AssetType.STOCK:
        upper = cleaned.upper()
        if DOT_CLASS_RE.match(upper):
            return upper.replace(".", "-")
        return upper
    return cleaned.lower()


def normalize_yahoo_search_query(raw: str) -> str:
    cleaned = raw.strip()
    upper = cleaned.upper()
    if DOT_CLASS_RE.match(upper):
        return upper.replace(".", "-")
    return cleaned


def format_stock_display_symbol(provider_id: str) -> str:
    upper = provider_id.strip().upper()
    if DASH_CLASS_RE.match(upper):
        return upper.replace("-", ".")
    return upper


def is_ticker_like_query(query: str) -> bool:
    return bool(TICKER_QUERY_RE.match(query.strip()))


def is_valid_price(value: object) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        and value >= 0
    )


def is_valid_timestamp(value: object) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        and value > 0
    )


def compute_daily_change_percent(
    latest_price: float | None,
    previous_price: float | None,
) -> float | None:
    if latest_price is None or previous_price is None or previous_price <= 0:
        return None
    change = ((latest_price - previous_price) / previous_price) * 100.0
    if not math.isfinite(change):
        return None
    return change


def _unix_seconds_to_utc_iso(ts_seconds: float) -> str:
    return datetime.fromtimestamp(ts_seconds, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _resolve_timezone(tz_name: object) -> timezone | ZoneInfo:
    if isinstance(tz_name, str) and tz_name.strip():
        try:
            return ZoneInfo(tz_name.strip())
        except ZoneInfoNotFoundError:
            return timezone.utc
    return timezone.utc


def _unavailable_quote(reason: str) -> PriceQuote:
    return PriceQuote(
        latest_price=None,
        latest_price_at=None,
        previous_price=None,
        previous_price_at=None,
        daily_change_percent=None,
        price_status=PriceStatus.UNAVAILABLE,
        error_reason=reason,
    )


def parse_yahoo_chart(payload: Any) -> tuple[PriceQuote, dict[str, str | None]]:
    empty_meta: dict[str, str | None] = {
        "symbol": None,
        "name": None,
        "exchange_or_market": None,
        "instrument_type": None,
    }
    if not isinstance(payload, dict):
        return _unavailable_quote("Invalid Yahoo chart response"), empty_meta

    chart = payload.get("chart")
    if not isinstance(chart, dict):
        return _unavailable_quote("Invalid Yahoo chart response"), empty_meta

    results = chart.get("result")
    if not isinstance(results, list) or not results or not isinstance(results[0], dict):
        error_obj = chart.get("error")
        if isinstance(error_obj, dict) and error_obj.get("description"):
            reason = str(error_obj["description"])
        else:
            reason = "No chart data returned by Yahoo Finance"
        return _unavailable_quote(reason), empty_meta

    entry = results[0]
    meta = entry.get("meta") if isinstance(entry.get("meta"), dict) else {}
    raw_symbol = meta.get("symbol")
    extracted_meta: dict[str, str | None] = {
        "symbol": format_stock_display_symbol(raw_symbol) if isinstance(raw_symbol, str) else None,
        "name": (
            str(meta["longName"]).strip()
            if isinstance(meta.get("longName"), str) and meta["longName"].strip()
            else (
                str(meta["shortName"]).strip()
                if isinstance(meta.get("shortName"), str) and meta["shortName"].strip()
                else None
            )
        ),
        "exchange_or_market": (
            str(meta["fullExchangeName"]).strip()
            if isinstance(meta.get("fullExchangeName"), str) and meta["fullExchangeName"].strip()
            else (
                str(meta["exchangeName"]).strip()
                if isinstance(meta.get("exchangeName"), str) and meta["exchangeName"].strip()
                else None
            )
        ),
        "instrument_type": (
            str(meta["instrumentType"]).strip()
            if isinstance(meta.get("instrumentType"), str) and meta["instrumentType"].strip()
            else None
        ),
    }

    tz = _resolve_timezone(meta.get("exchangeTimezoneName"))
    timestamps = entry.get("timestamp")
    indicators = entry.get("indicators")
    closes: list[Any] = []
    if isinstance(indicators, dict):
        quote_list = indicators.get("quote")
        if isinstance(quote_list, list) and quote_list and isinstance(quote_list[0], dict):
            raw_closes = quote_list[0].get("close")
            if isinstance(raw_closes, list):
                closes = raw_closes

    by_date: dict[date, tuple[float, float]] = {}
    if isinstance(timestamps, list):
        for ts, close in zip(timestamps, closes):
            if is_valid_timestamp(ts) and is_valid_price(close):
                trading_day = datetime.fromtimestamp(float(ts), tz=tz).date()
                by_date[trading_day] = (float(ts), float(close))

    reg_price = meta.get("regularMarketPrice")
    reg_time = meta.get("regularMarketTime")
    if is_valid_price(reg_price) and is_valid_timestamp(reg_time):
        reg_day = datetime.fromtimestamp(float(reg_time), tz=tz).date()
        if not by_date or reg_day >= max(by_date):
            by_date[reg_day] = (float(reg_time), float(reg_price))

    if not by_date:
        return _unavailable_quote("No valid price data in Yahoo response"), extracted_meta

    ordered_days = [by_date[day] for day in sorted(by_date)]
    if len(ordered_days) == 1:
        latest_ts, latest_price = ordered_days[0]
        return (
            PriceQuote(
                latest_price=latest_price,
                latest_price_at=_unix_seconds_to_utc_iso(latest_ts),
                previous_price=None,
                previous_price_at=None,
                daily_change_percent=None,
                price_status=PriceStatus.PARTIAL,
                error_reason="Previous trading day close unavailable",
            ),
            extracted_meta,
        )

    prev_ts, prev_price = ordered_days[-2]
    latest_ts, latest_price = ordered_days[-1]
    daily_change = compute_daily_change_percent(latest_price, prev_price)
    if daily_change is None:
        return (
            PriceQuote(
                latest_price=latest_price,
                latest_price_at=_unix_seconds_to_utc_iso(latest_ts),
                previous_price=prev_price,
                previous_price_at=_unix_seconds_to_utc_iso(prev_ts),
                daily_change_percent=None,
                price_status=PriceStatus.PARTIAL,
                error_reason="Previous price is zero; cannot compute daily change",
            ),
            extracted_meta,
        )

    return (
        PriceQuote(
            latest_price=latest_price,
            latest_price_at=_unix_seconds_to_utc_iso(latest_ts),
            previous_price=prev_price,
            previous_price_at=_unix_seconds_to_utc_iso(prev_ts),
            daily_change_percent=daily_change,
            price_status=PriceStatus.OK,
            error_reason=None,
        ),
        extracted_meta,
    )


def parse_coingecko_market_chart(payload: Any) -> PriceQuote:
    if not isinstance(payload, dict):
        return _unavailable_quote("Invalid CoinGecko market_chart response")

    raw_prices = payload.get("prices")
    if not isinstance(raw_prices, list):
        return _unavailable_quote("Invalid CoinGecko prices list")

    by_ts_ms: dict[float, float] = {}
    for point in raw_prices:
        if not isinstance(point, (list, tuple)) or len(point) < 2:
            continue
        ts_ms, price = point[0], point[1]
        if is_valid_timestamp(ts_ms) and is_valid_price(price):
            by_ts_ms[float(ts_ms)] = float(price)

    if not by_ts_ms:
        return _unavailable_quote("No valid price data in CoinGecko response")

    ordered_points = [(ts_ms, by_ts_ms[ts_ms]) for ts_ms in sorted(by_ts_ms)]
    if len(ordered_points) == 1:
        latest_ms, latest_price = ordered_points[0]
        return PriceQuote(
            latest_price=latest_price,
            latest_price_at=_unix_seconds_to_utc_iso(latest_ms / 1000.0),
            previous_price=None,
            previous_price_at=None,
            daily_change_percent=None,
            price_status=PriceStatus.PARTIAL,
            error_reason="Previous 24h price unavailable",
        )

    prev_ms, prev_price = ordered_points[0]
    latest_ms, latest_price = ordered_points[-1]
    daily_change = compute_daily_change_percent(latest_price, prev_price)
    if daily_change is None:
        return PriceQuote(
            latest_price=latest_price,
            latest_price_at=_unix_seconds_to_utc_iso(latest_ms / 1000.0),
            previous_price=prev_price,
            previous_price_at=_unix_seconds_to_utc_iso(prev_ms / 1000.0),
            daily_change_percent=None,
            price_status=PriceStatus.PARTIAL,
            error_reason="Previous price is zero; cannot compute daily change",
        )

    return PriceQuote(
        latest_price=latest_price,
        latest_price_at=_unix_seconds_to_utc_iso(latest_ms / 1000.0),
        previous_price=prev_price,
        previous_price_at=_unix_seconds_to_utc_iso(prev_ms / 1000.0),
        daily_change_percent=daily_change,
        price_status=PriceStatus.OK,
        error_reason=None,
    )
