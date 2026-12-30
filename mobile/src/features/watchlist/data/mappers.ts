import type {
  PartialDataBanner,
  ProviderStatuses,
  SearchViewResult,
  WatchlistDetailScreenState,
  WatchlistItem,
  WatchlistListScreenState,
  WatchlistSummary,
} from "../business/models";
import type {
  ProviderStatusesDto,
  SearchResponseDto,
  WatchlistDetailDto,
  WatchlistItemDetailDto,
  WatchlistSummaryDto,
} from "../service/watchlistService";

function mapProviderStatuses(dto: ProviderStatusesDto): ProviderStatuses {
  return {
    yahoo: {
      ok: dto.yahoo.ok,
      error: dto.yahoo.error ?? null,
    },
    coingecko: {
      ok: dto.coingecko.ok,
      error: dto.coingecko.error ?? null,
    },
  };
}

function collectProviderWarnings(statuses: ProviderStatuses): string[] {
  const warnings: string[] = [];
  if (!statuses.yahoo.ok) {
    warnings.push(`Yahoo Finance: ${statuses.yahoo.error ?? "Unavailable"}`);
  }
  if (!statuses.coingecko.ok) {
    warnings.push(`CoinGecko: ${statuses.coingecko.error ?? "Unavailable"}`);
  }
  return warnings;
}

function mapWatchlistItem(dto: WatchlistItemDetailDto): WatchlistItem {
  return {
    id: dto.id,
    assetType: dto.asset_type,
    providerId: dto.provider_id,
    symbol: dto.symbol,
    name: dto.name,
    exchangeOrMarket: dto.exchange_or_market ?? null,
    position: dto.position,
    addedAt: dto.added_at,
    latestPrice: dto.latest_price ?? null,
    latestPriceAt: dto.latest_price_at ?? null,
    previousPrice: dto.previous_price ?? null,
    previousPriceAt: dto.previous_price_at ?? null,
    // Always preserve backend daily_change_percent as-is; never recalculate in mobile.
    dailyChangePercent: dto.daily_change_percent ?? null,
    priceStatus: dto.price_status,
    errorReason: dto.error_reason ?? null,
  };
}

function buildPartialBanner(
  statuses: ProviderStatuses,
  items: readonly WatchlistItem[],
): PartialDataBanner | null {
  const providerWarnings = collectProviderWarnings(statuses);
  const degradedItems = items.filter((item) => item.priceStatus !== "ok");

  if (providerWarnings.length === 0 && degradedItems.length === 0) {
    return null;
  }

  const details =
    providerWarnings.length > 0
      ? providerWarnings
      : degradedItems
          .map((item) => `${item.symbol}: ${item.errorReason ?? "Incomplete price data"}`)
          .slice(0, 3);

  const affectedCount = degradedItems.length;
  const allUnavailable = affectedCount === items.length && items.length > 0;
  const title = allUnavailable
    ? "Live prices unavailable"
    : "Partial market data";

  return {
    title,
    details,
    affectedCount,
    allUnavailable,
  };
}

export function mapWatchlistSummary(dto: WatchlistSummaryDto): WatchlistSummary {
  return {
    id: dto.id,
    name: dto.name,
    version: dto.version,
    itemCount: dto.item_count,
    createdAt: dto.created_at,
  };
}

export function mapWatchlistListToScreenState(
  dtos: WatchlistSummaryDto[],
): WatchlistListScreenState {
  if (dtos.length === 0) {
    return { kind: "empty" };
  }
  return {
    kind: "ready",
    watchlists: dtos.map(mapWatchlistSummary),
  };
}

export function mapWatchlistDetailToScreenState(
  dto: WatchlistDetailDto,
): WatchlistDetailScreenState {
  const providerStatuses = mapProviderStatuses(dto.provider_statuses);
  const watchlist = {
    id: dto.id,
    name: dto.name,
    version: dto.version,
    createdAt: dto.created_at,
    providerStatuses,
  };

  if (dto.items.length === 0) {
    return { kind: "empty", watchlist };
  }

  const items = dto.items.map(mapWatchlistItem);
  return {
    kind: "ready",
    watchlist,
    items,
    partialBanner: buildPartialBanner(providerStatuses, items),
  };
}

export function mapSearchResponse(dto: SearchResponseDto): SearchViewResult {
  const statuses = mapProviderStatuses(dto.provider_statuses);
  return {
    query: dto.query,
    results: dto.results.map((item) => ({
      assetType: item.asset_type,
      providerId: item.provider_id,
      symbol: item.symbol,
      name: item.name,
      exchangeOrMarket: item.exchange_or_market ?? null,
    })),
    providerWarnings: collectProviderWarnings(statuses),
  };
}
