export type AssetType = "stock" | "crypto";

export type PriceStatus = "ok" | "partial" | "unavailable";

export type SortMode = "saved" | "daily_change_desc";

export interface ProviderStatus {
  ok: boolean;
  error: string | null;
}

export interface ProviderStatuses {
  yahoo: ProviderStatus;
  coingecko: ProviderStatus;
}

export interface PartialDataBanner {
  title: string;
  details: string[];
  affectedCount: number;
  allUnavailable: boolean;
}

export interface WatchlistSummary {
  id: number;
  name: string;
  version: number;
  itemCount: number;
  createdAt: string;
}

export interface WatchlistMeta {
  id: number;
  name: string;
  version: number;
  createdAt: string;
  providerStatuses: ProviderStatuses;
}

export interface WatchlistItem {
  id: number;
  assetType: AssetType;
  providerId: string;
  symbol: string;
  name: string;
  exchangeOrMarket: string | null;
  position: number;
  addedAt: string;
  latestPrice: number | null;
  latestPriceAt: string | null;
  previousPrice: number | null;
  previousPriceAt: string | null;
  dailyChangePercent: number | null;
  priceStatus: PriceStatus;
  errorReason: string | null;
}

export interface SearchResultItem {
  assetType: AssetType;
  providerId: string;
  symbol: string;
  name: string;
  exchangeOrMarket: string | null;
}

export interface SearchViewResult {
  query: string;
  results: SearchResultItem[];
  providerWarnings: string[];
}

export type WatchlistListScreenState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "empty" }
  | { kind: "ready"; watchlists: WatchlistSummary[] };

export type WatchlistDetailScreenState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "empty"; watchlist: WatchlistMeta }
  | {
      kind: "ready";
      watchlist: WatchlistMeta;
      items: WatchlistItem[];
      partialBanner: PartialDataBanner | null;
    };

export function assetKey(assetType: AssetType, providerId: string): string {
  return `${assetType}:${providerId}`;
}
