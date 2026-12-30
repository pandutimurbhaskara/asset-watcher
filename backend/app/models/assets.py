from __future__ import annotations

from enum import Enum

from pydantic import BaseModel


class AssetType(str, Enum):
    STOCK = "stock"
    CRYPTO = "crypto"


class PriceStatus(str, Enum):
    OK = "ok"
    PARTIAL = "partial"
    UNAVAILABLE = "unavailable"


class ProviderStatus(BaseModel):
    ok: bool
    error: str | None = None


class ProviderStatuses(BaseModel):
    yahoo: ProviderStatus
    coingecko: ProviderStatus


class SearchResult(BaseModel):
    asset_type: AssetType
    provider_id: str
    symbol: str
    name: str
    exchange_or_market: str | None = None


class SearchResponse(BaseModel):
    query: str
    results: list[SearchResult]
    provider_statuses: ProviderStatuses


class PriceQuote(BaseModel):
    latest_price: float | None = None
    latest_price_at: str | None = None
    previous_price: float | None = None
    previous_price_at: str | None = None
    daily_change_percent: float | None = None
    price_status: PriceStatus
    error_reason: str | None = None
