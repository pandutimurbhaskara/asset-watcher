import type { components } from "../../../data/api/generated/schema";
import { HttpClient } from "../../../infrastructure/http/client";

export type AssetTypeDto = components["schemas"]["AssetType"];
export type PriceStatusDto = components["schemas"]["PriceStatus"];
export type ProviderStatusDto = components["schemas"]["ProviderStatus"];
export type ProviderStatusesDto = components["schemas"]["ProviderStatuses"];
export type SearchResultDto = components["schemas"]["SearchResult"];
export type SearchResponseDto = components["schemas"]["SearchResponse"];
export type WatchlistCreateDto = components["schemas"]["WatchlistCreate"];
export type WatchlistSummaryDto = components["schemas"]["WatchlistSummary"];
export type WatchlistItemCreateDto = components["schemas"]["WatchlistItemCreate"];
export type WatchlistItemAddedDto = components["schemas"]["WatchlistItemAdded"];
export type WatchlistItemDetailDto = components["schemas"]["WatchlistItemDetail"];
export type WatchlistDetailDto = components["schemas"]["WatchlistDetail"];
export type ReorderRequestDto = components["schemas"]["ReorderRequest"];
export type ReorderResponseDto = components["schemas"]["ReorderResponse"];

export class WatchlistService {
  private readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }

  listWatchlists(): Promise<WatchlistSummaryDto[]> {
    return this.http.request<WatchlistSummaryDto[]>("/watchlists", { method: "GET" });
  }

  createWatchlist(name: string): Promise<WatchlistSummaryDto> {
    const payload: WatchlistCreateDto = { name };
    return this.http.request<WatchlistSummaryDto>("/watchlists", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  deleteWatchlist(watchlistId: string): Promise<void> {
    const encodedId = encodeURIComponent(watchlistId);
    return this.http.request<void>(`/watchlists/${encodedId}`, { method: "DELETE" });
  }

  getWatchlistDetail(watchlistId: string): Promise<WatchlistDetailDto> {
    const encodedId = encodeURIComponent(watchlistId);
    return this.http.request<WatchlistDetailDto>(`/watchlists/${encodedId}`, {
      method: "GET",
    });
  }

  searchAssets(query: string): Promise<SearchResponseDto> {
    const encoded = encodeURIComponent(query.trim());
    return this.http.request<SearchResponseDto>(`/search?q=${encoded}`, { method: "GET" });
  }

  addItem(
    watchlistId: string,
    payload: WatchlistItemCreateDto,
  ): Promise<WatchlistItemAddedDto> {
    const encodedId = encodeURIComponent(watchlistId);
    return this.http.request<WatchlistItemAddedDto>(`/watchlists/${encodedId}/items`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  removeItem(watchlistId: string, itemId: string): Promise<void> {
    const encodedWlId = encodeURIComponent(watchlistId);
    const encodedItemId = encodeURIComponent(itemId);
    return this.http.request<void>(`/watchlists/${encodedWlId}/items/${encodedItemId}`, {
      method: "DELETE",
    });
  }

  reorderItems(
    watchlistId: string,
    payload: ReorderRequestDto,
  ): Promise<ReorderResponseDto> {
    const encodedId = encodeURIComponent(watchlistId);
    return this.http.request<ReorderResponseDto>(`/watchlists/${encodedId}/order`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  }
}
