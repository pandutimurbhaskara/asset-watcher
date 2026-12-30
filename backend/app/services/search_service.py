from __future__ import annotations

import asyncio
from typing import Any

from app.models.assets import (
    AssetType,
    PriceStatus,
    ProviderStatus,
    ProviderStatuses,
    SearchResponse,
    SearchResult,
)
from app.repositories.coingecko_client import CoinGeckoClient
from app.repositories.yahoo_client import (
    UpstreamAssetNotFoundError,
    UpstreamUnavailableError,
    YahooClient,
)
from app.services.pricing_service import (
    format_stock_display_symbol,
    is_ticker_like_query,
    normalize_provider_id,
    normalize_yahoo_search_query,
    parse_yahoo_chart,
)

ALLOWED_YAHOO_TYPES = {"EQUITY", "ETF"}
MAX_METADATA_CACHE_ENTRIES = 500


class SearchService:
    def __init__(
        self,
        yahoo_client: YahooClient,
        coingecko_client: CoinGeckoClient,
        metadata_cache: dict[tuple[str, str], dict[str, str | None]] | None = None,
    ) -> None:
        self._yahoo = yahoo_client
        self._coingecko = coingecko_client
        self._metadata_cache = metadata_cache if metadata_cache is not None else {}

    async def search(self, query: str) -> SearchResponse:
        cleaned = query.strip()
        (stock_results, yahoo_status), (crypto_results, cg_status) = await asyncio.gather(
            self._search_yahoo(cleaned),
            self._search_coingecko(cleaned),
        )
        return SearchResponse(
            query=cleaned,
            results=[*stock_results, *crypto_results],
            provider_statuses=ProviderStatuses(yahoo=yahoo_status, coingecko=cg_status),
        )

    async def _search_yahoo(
        self, query: str
    ) -> tuple[list[SearchResult], ProviderStatus]:
        yahoo_query = normalize_yahoo_search_query(query)
        try:
            raw_quotes = await self._yahoo.search(yahoo_query)
        except UpstreamUnavailableError as exc:
            return [], ProviderStatus(ok=False, error=exc.reason)
        except UpstreamAssetNotFoundError:
            raw_quotes = []

        results: list[SearchResult] = []
        seen_ids: set[str] = set()
        for quote in raw_quotes:
            quote_type = quote.get("quoteType")
            if quote_type is not None and str(quote_type).upper() not in ALLOWED_YAHOO_TYPES:
                continue

            raw_symbol = quote.get("symbol")
            if not isinstance(raw_symbol, str) or not raw_symbol.strip():
                continue
            try:
                provider_id = normalize_provider_id(AssetType.STOCK, raw_symbol)
            except ValueError:
                continue
            if provider_id in seen_ids:
                continue
            seen_ids.add(provider_id)

            symbol = format_stock_display_symbol(provider_id)
            name = _first_non_empty(quote.get("longname"), quote.get("shortname")) or symbol
            exchange = _first_non_empty(quote.get("exchDisp"), quote.get("exchange"))

            result = SearchResult(
                asset_type=AssetType.STOCK,
                provider_id=provider_id,
                symbol=symbol,
                name=name,
                exchange_or_market=exchange,
            )
            results.append(result)
            self._remember_metadata(AssetType.STOCK, provider_id, symbol, name, exchange)

        if is_ticker_like_query(query):
            try:
                candidate_id = normalize_provider_id(AssetType.STOCK, query)
            except ValueError:
                candidate_id = ""
            if candidate_id and candidate_id not in seen_ids:
                exact = await self._lookup_exact_yahoo_ticker(candidate_id)
                if exact is not None:
                    results.insert(0, exact)

        return results, ProviderStatus(ok=True, error=None)

    async def _lookup_exact_yahoo_ticker(self, provider_id: str) -> SearchResult | None:
        try:
            payload = await self._yahoo.fetch_chart(provider_id)
        except (UpstreamAssetNotFoundError, UpstreamUnavailableError):
            return None

        quote, meta = parse_yahoo_chart(payload)
        inst_type = meta.get("instrument_type")
        if inst_type is not None and inst_type.upper() not in ALLOWED_YAHOO_TYPES:
            return None
        if meta.get("symbol") is None and quote.price_status == PriceStatus.UNAVAILABLE:
            return None

        symbol = meta.get("symbol") or format_stock_display_symbol(provider_id)
        name = meta.get("name") or symbol
        exchange = meta.get("exchange_or_market")
        self._remember_metadata(AssetType.STOCK, provider_id, symbol, name, exchange)
        return SearchResult(
            asset_type=AssetType.STOCK,
            provider_id=provider_id,
            symbol=symbol,
            name=name,
            exchange_or_market=exchange,
        )

    async def _search_coingecko(
        self, query: str
    ) -> tuple[list[SearchResult], ProviderStatus]:
        try:
            raw_coins = await self._coingecko.search(query)
        except UpstreamUnavailableError as exc:
            return [], ProviderStatus(ok=False, error=exc.reason)
        except UpstreamAssetNotFoundError:
            raw_coins = []

        results: list[SearchResult] = []
        seen_ids: set[str] = set()
        for coin in raw_coins:
            raw_id = coin.get("id")
            if not isinstance(raw_id, str) or not raw_id.strip():
                continue
            try:
                provider_id = normalize_provider_id(AssetType.CRYPTO, raw_id)
            except ValueError:
                continue
            if provider_id in seen_ids:
                continue
            seen_ids.add(provider_id)

            symbol = (_first_non_empty(coin.get("symbol")) or provider_id).upper()
            name = _first_non_empty(coin.get("name")) or symbol
            rank = coin.get("market_cap_rank")
            if isinstance(rank, int) and not isinstance(rank, bool) and rank > 0:
                market = f"Rank #{rank}"
            else:
                market = "Crypto"

            results.append(
                SearchResult(
                    asset_type=AssetType.CRYPTO,
                    provider_id=provider_id,
                    symbol=symbol,
                    name=name,
                    exchange_or_market=market,
                )
            )
            self._remember_metadata(AssetType.CRYPTO, provider_id, symbol, name, market)
            if len(results) >= 10:
                break

        return results, ProviderStatus(ok=True, error=None)

    def _remember_metadata(
        self,
        asset_type: AssetType,
        provider_id: str,
        symbol: str,
        name: str,
        exchange_or_market: str | None,
    ) -> None:
        key = (asset_type.value, provider_id)
        if key not in self._metadata_cache and len(self._metadata_cache) >= MAX_METADATA_CACHE_ENTRIES:
            oldest_key = next(iter(self._metadata_cache))
            self._metadata_cache.pop(oldest_key, None)
        self._metadata_cache[key] = {
            "symbol": symbol,
            "name": name,
            "exchange_or_market": exchange_or_market,
        }


def _first_non_empty(*values: Any) -> str | None:
    for value in values:
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None
