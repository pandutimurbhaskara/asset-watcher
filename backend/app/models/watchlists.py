from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.models.assets import AssetType, PriceStatus, ProviderStatuses

NonBlankName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
]


class WatchlistCreate(BaseModel):
    name: NonBlankName


class WatchlistSummary(BaseModel):
    id: str
    name: str
    version: int
    item_count: int
    created_at: str


class WatchlistItemCreate(BaseModel):
    asset_type: AssetType
    provider_id: str = Field(..., min_length=1, max_length=64)
    symbol: str | None = None
    name: str | None = None
    exchange_or_market: str | None = None


class WatchlistItemAdded(BaseModel):
    id: str
    watchlist_id: str
    watchlist_version: int
    asset_type: AssetType
    provider_id: str
    symbol: str
    name: str
    exchange_or_market: str | None
    position: int
    added_at: str


class WatchlistItemDetail(BaseModel):
    id: str
    asset_type: AssetType
    provider_id: str
    symbol: str
    name: str
    exchange_or_market: str | None
    position: int
    added_at: str
    latest_price: float | None
    latest_price_at: str | None
    previous_price: float | None
    previous_price_at: str | None
    daily_change_percent: float | None
    price_status: PriceStatus
    error_reason: str | None


class WatchlistDetail(BaseModel):
    id: str
    name: str
    version: int
    created_at: str
    provider_statuses: ProviderStatuses
    items: list[WatchlistItemDetail]


class ReorderRequest(BaseModel):
    expected_version: int = Field(..., ge=1)
    item_ids: list[str]


class ReorderResponse(BaseModel):
    watchlist_id: str
    version: int
    item_ids: list[str]
