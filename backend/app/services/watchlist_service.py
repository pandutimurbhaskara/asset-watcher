from __future__ import annotations

import asyncio
import logging

from app.models.assets import (
    AssetType,
    PriceQuote,
    PriceStatus,
    ProviderStatus,
    ProviderStatuses,
)
from app.models.watchlists import (
    ReorderRequest,
    ReorderResponse,
    WatchlistDetail,
    WatchlistItemAdded,
    WatchlistItemCreate,
    WatchlistItemDetail,
    WatchlistSummary,
)
from app.repositories.cache import AsyncTTLCache
from app.repositories.coingecko_client import CoinGeckoClient
from app.repositories.watchlist_repo import (
    DuplicateAssetError,
    WatchlistItemRecord,
    WatchlistRecord,
    WatchlistRepository,
)
from app.repositories.yahoo_client import (
    UpstreamAssetNotFoundError,
    UpstreamUnavailableError,
    YahooClient,
)
from app.services.pricing_service import (
    format_stock_display_symbol,
    normalize_provider_id,
    parse_coingecko_market_chart,
    parse_yahoo_chart,
)

logger = logging.getLogger(__name__)


def _to_summary(record: WatchlistRecord) -> WatchlistSummary:
    return WatchlistSummary(
        id=record.id,
        name=record.name,
        version=record.version,
        item_count=record.item_count,
        created_at=record.created_at,
    )


def _summarize_provider(quotes: list[PriceQuote]) -> ProviderStatus:
    if not quotes:
        return ProviderStatus(ok=True, error=None)
    failures = [q for q in quotes if q.price_status != PriceStatus.OK]
    if not failures:
        return ProviderStatus(ok=True, error=None)
    reasons = list(dict.fromkeys(q.error_reason or "Price data unavailable" for q in failures))
    if len(failures) == len(quotes):
        return ProviderStatus(ok=False, error=reasons[0])
    return ProviderStatus(
        ok=False,
        error=f"{len(failures)} of {len(quotes)} items degraded: {reasons[0]}",
    )


def _clean_optional(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped if stripped else None


class WatchlistService:
    def __init__(
        self,
        repo: WatchlistRepository,
        yahoo_client: YahooClient,
        coingecko_client: CoinGeckoClient,
        price_cache: AsyncTTLCache[PriceQuote],
        metadata_cache: dict[tuple[str, str], dict[str, str | None]] | None = None,
        request_counter: dict[str, int] | None = None,
    ) -> None:
        self._repo = repo
        self._yahoo = yahoo_client
        self._coingecko = coingecko_client
        self._price_cache = price_cache
        self._metadata_cache = metadata_cache if metadata_cache is not None else {}
        self._request_counter = request_counter

    def create_watchlist(self, name: str) -> WatchlistSummary:
        return _to_summary(self._repo.create_watchlist(name))

    def list_watchlists(self) -> list[WatchlistSummary]:
        return [_to_summary(r) for r in self._repo.list_watchlists()]

    def delete_watchlist(self, watchlist_id: int) -> None:
        self._repo.delete_watchlist(watchlist_id)

    def remove_item(self, watchlist_id: int, item_id: int) -> None:
        self._repo.remove_item(watchlist_id, item_id)

    def reorder_items(
        self, watchlist_id: int, payload: ReorderRequest
    ) -> ReorderResponse:
        new_version = self._repo.reorder_items(
            watchlist_id=watchlist_id,
            expected_version=payload.expected_version,
            item_ids=payload.item_ids,
        )
        return ReorderResponse(
            watchlist_id=watchlist_id,
            version=new_version,
            item_ids=payload.item_ids,
        )

    async def add_item(
        self, watchlist_id: int, payload: WatchlistItemCreate
    ) -> WatchlistItemAdded:
        self._repo.get_watchlist(watchlist_id)
        canonical_id = normalize_provider_id(payload.asset_type, payload.provider_id)

        if self._repo.has_asset(watchlist_id, payload.asset_type.value, canonical_id):
            raise DuplicateAssetError(
                f"Asset ({payload.asset_type.value}, {canonical_id}) is already in watchlist {watchlist_id}"
            )

        if payload.asset_type == AssetType.STOCK:
            symbol, name, exchange = await self._verify_and_resolve_stock(canonical_id, payload)
        else:
            symbol, name, exchange = await self._verify_and_resolve_crypto(canonical_id, payload)

        record, new_version = self._repo.add_item(
            watchlist_id=watchlist_id,
            asset_type=payload.asset_type.value,
            provider_id=canonical_id,
            symbol=symbol,
            name=name,
            exchange_or_market=exchange,
        )
        return WatchlistItemAdded(
            id=record.id,
            watchlist_id=record.watchlist_id,
            watchlist_version=new_version,
            asset_type=AssetType(record.asset_type),
            provider_id=record.provider_id,
            symbol=record.symbol,
            name=record.name,
            exchange_or_market=record.exchange_or_market,
            position=record.position,
            added_at=record.added_at,
        )

    async def get_watchlist_detail(self, watchlist_id: int) -> WatchlistDetail:
        wl = self._repo.get_watchlist(watchlist_id)
        records = self._repo.list_items(watchlist_id)

        before_yahoo = self._request_counter.get("yahoo", 0) if self._request_counter is not None else 0
        before_cg = self._request_counter.get("coingecko", 0) if self._request_counter is not None else 0

        quotes = await asyncio.gather(*(self._fetch_item_quote(r) for r in records))

        if self._request_counter is not None:
            yahoo_delta = self._request_counter.get("yahoo", 0) - before_yahoo
            cg_delta = self._request_counter.get("coingecko", 0) - before_cg
            logger.info(
                "watchlist_detail id=%s items=%s yahoo_requests=%s coingecko_requests=%s",
                watchlist_id,
                len(records),
                yahoo_delta,
                cg_delta,
            )

        yahoo_quotes: list[PriceQuote] = []
        cg_quotes: list[PriceQuote] = []
        items: list[WatchlistItemDetail] = []

        for record, quote in zip(records, quotes):
            asset_type = AssetType(record.asset_type)
            if asset_type == AssetType.STOCK:
                yahoo_quotes.append(quote)
            else:
                cg_quotes.append(quote)

            items.append(
                WatchlistItemDetail(
                    id=record.id,
                    asset_type=asset_type,
                    provider_id=record.provider_id,
                    symbol=record.symbol,
                    name=record.name,
                    exchange_or_market=record.exchange_or_market,
                    position=record.position,
                    added_at=record.added_at,
                    latest_price=quote.latest_price,
                    latest_price_at=quote.latest_price_at,
                    previous_price=quote.previous_price,
                    previous_price_at=quote.previous_price_at,
                    daily_change_percent=quote.daily_change_percent,
                    price_status=quote.price_status,
                    error_reason=quote.error_reason,
                )
            )

        return WatchlistDetail(
            id=wl.id,
            name=wl.name,
            version=wl.version,
            created_at=wl.created_at,
            provider_statuses=ProviderStatuses(
                yahoo=_summarize_provider(yahoo_quotes),
                coingecko=_summarize_provider(cg_quotes),
            ),
            items=items,
        )

    async def _verify_and_resolve_stock(
        self, canonical_id: str, payload: WatchlistItemCreate
    ) -> tuple[str, str, str | None]:
        cached = self._price_cache.get(("yahoo", canonical_id))
        cached_meta = self._metadata_cache.get((AssetType.STOCK.value, canonical_id), {})
        meta: dict[str, str | None] = dict(cached_meta)

        if cached is None or not (_clean_optional(payload.name) or meta.get("name")):
            chart = await self._yahoo.fetch_chart(canonical_id)
            quote, fetched_meta = parse_yahoo_chart(chart)
            if fetched_meta.get("symbol") is None and quote.price_status == PriceStatus.UNAVAILABLE:
                raise UpstreamAssetNotFoundError(f"Unknown stock asset: {canonical_id}")
            if quote.price_status == PriceStatus.OK:
                self._price_cache.set(("yahoo", canonical_id), quote)
            meta = fetched_meta

        symbol = format_stock_display_symbol(canonical_id)
        name = _clean_optional(payload.name) or meta.get("name") or symbol
        exchange = _clean_optional(payload.exchange_or_market) or meta.get("exchange_or_market")
        return symbol, name, exchange

    async def _verify_and_resolve_crypto(
        self, canonical_id: str, payload: WatchlistItemCreate
    ) -> tuple[str, str, str | None]:
        cached = self._price_cache.get(("coingecko", canonical_id))
        if cached is None:
            chart = await self._coingecko.fetch_market_chart(canonical_id)
            quote = parse_coingecko_market_chart(chart)
            if quote.price_status == PriceStatus.OK:
                self._price_cache.set(("coingecko", canonical_id), quote)

        cached_meta = self._metadata_cache.get((AssetType.CRYPTO.value, canonical_id), {})
        symbol = (
            _clean_optional(payload.symbol)
            or cached_meta.get("symbol")
            or canonical_id.upper()
        ).upper()
        name = (
            _clean_optional(payload.name)
            or cached_meta.get("name")
            or canonical_id.replace("-", " ").title()
        )
        exchange = (
            _clean_optional(payload.exchange_or_market)
            or cached_meta.get("exchange_or_market")
            or "Crypto"
        )
        return symbol, name, exchange

    async def _fetch_item_quote(self, record: WatchlistItemRecord) -> PriceQuote:
        asset_type = AssetType(record.asset_type)
        provider = "yahoo" if asset_type == AssetType.STOCK else "coingecko"
        cache_key = (provider, record.provider_id)

        async def fetch() -> PriceQuote:
            try:
                if asset_type == AssetType.STOCK:
                    payload = await self._yahoo.fetch_chart(record.provider_id)
                    quote, _ = parse_yahoo_chart(payload)
                    return quote
                payload = await self._coingecko.fetch_market_chart(record.provider_id)
                return parse_coingecko_market_chart(payload)
            except UpstreamAssetNotFoundError as exc:
                return PriceQuote(
                    price_status=PriceStatus.UNAVAILABLE,
                    error_reason=str(exc) or "Asset not found upstream",
                )
            except UpstreamUnavailableError as exc:
                return PriceQuote(
                    price_status=PriceStatus.UNAVAILABLE,
                    error_reason=exc.reason,
                )

        return await self._price_cache.get_or_fetch(
            cache_key,
            fetch,
            should_cache=lambda q: q.price_status == PriceStatus.OK,
        )
