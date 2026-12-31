import { describe, expect, it } from "vitest";

import {
  mapSearchResponse,
  mapWatchlistDetailToScreenState,
  mapWatchlistListToScreenState,
} from "../src/features/watchlist/data/mappers";
import type {
  SearchResponseDto,
  WatchlistDetailDto,
} from "../src/features/watchlist/service/watchlistService";

describe("mapWatchlistDetailToScreenState", () => {
  it("maps partial-data response (Yahoo down, CoinGecko healthy) into ready state with warning banner and null stock prices", () => {
    const dto: WatchlistDetailDto = {
      id: "01941a2b-0001-7000-8000-000000000001",
      name: "Core",
      version: 5,
      created_at: "2026-12-30T03:00:00Z",
      provider_statuses: {
        yahoo: { ok: false, error: "Yahoo Finance rate limited (429)" },
        coingecko: { ok: true, error: null },
      },
      items: [
        {
          id: "01941a2b-0010-7000-8000-000000000010",
          asset_type: "stock",
          provider_id: "BRK-B",
          symbol: "BRK.B",
          name: "Berkshire Hathaway Inc.",
          exchange_or_market: "NYSE",
          position: 0,
          added_at: "2026-12-30T03:01:00Z",
          latest_price: null,
          latest_price_at: null,
          previous_price: null,
          previous_price_at: null,
          daily_change_percent: null,
          price_status: "unavailable",
          error_reason: "Yahoo Finance rate limited (429)",
        },
        {
          id: "01941a2b-0011-7000-8000-000000000011",
          asset_type: "crypto",
          provider_id: "ethereum",
          symbol: "ETH",
          name: "Ethereum",
          exchange_or_market: "Rank #2",
          position: 1,
          added_at: "2026-12-30T03:02:00Z",
          latest_price: 1541.536668,
          latest_price_at: "2026-12-30T03:49:00Z",
          previous_price: 1580.6,
          previous_price_at: "2026-12-29T03:49:00Z",
          daily_change_percent: -2.471,
          price_status: "ok",
          error_reason: null,
        },
      ],
    };

    const state = mapWatchlistDetailToScreenState(dto);
    expect(state.kind).toBe("ready");
    if (state.kind !== "ready") return;

    expect(state.partialBanner).not.toBeNull();
    expect(state.partialBanner?.affectedCount).toBe(1);
    expect(state.partialBanner?.details.join(" ")).toContain("Yahoo");
    expect(state.partialBanner?.details.join(" ")).toContain("429");

    const [stock, crypto] = state.items;
    expect(stock.symbol).toBe("BRK.B");
    expect(stock.latestPrice).toBeNull();
    expect(stock.previousPrice).toBeNull();
    expect(stock.dailyChangePercent).toBeNull();
    expect(stock.priceStatus).toBe("unavailable");
    expect(stock.errorReason).toBe("Yahoo Finance rate limited (429)");

    expect(crypto.symbol).toBe("ETH");
    expect(crypto.latestPrice).toBe(1541.536668);
    expect(crypto.dailyChangePercent).toBe(-2.471);
    expect(crypto.priceStatus).toBe("ok");
  });

  it("maps both-providers-down response with saved items as ready+partialBanner, never empty", () => {
    const dto: WatchlistDetailDto = {
      id: "01941a2b-0002-7000-8000-000000000002",
      name: "Offline Test",
      version: 3,
      created_at: "2026-12-30T03:00:00Z",
      provider_statuses: {
        yahoo: { ok: false, error: "Yahoo Finance timed out" },
        coingecko: { ok: false, error: "CoinGecko timed out" },
      },
      items: [
        {
          id: "01941a2b-0020-7000-8000-000000000020",
          asset_type: "stock",
          provider_id: "AAPL",
          symbol: "AAPL",
          name: "Apple Inc.",
          exchange_or_market: "NASDAQ",
          position: 0,
          added_at: "2026-12-30T03:01:00Z",
          latest_price: null,
          latest_price_at: null,
          previous_price: null,
          previous_price_at: null,
          daily_change_percent: null,
          price_status: "unavailable",
          error_reason: "Yahoo Finance timed out",
        },
      ],
    };

    const state = mapWatchlistDetailToScreenState(dto);
    expect(state.kind).toBe("ready");
    if (state.kind !== "ready") return;
    expect(state.items).toHaveLength(1);
    expect(state.partialBanner).not.toBeNull();
    expect(state.partialBanner?.details).toHaveLength(2);
  });

  it("maps 0-item watchlist as empty screen state", () => {
    const dto: WatchlistDetailDto = {
      id: "01941a2b-0003-7000-8000-000000000003",
      name: "Brand New",
      version: 1,
      created_at: "2026-12-30T03:00:00Z",
      provider_statuses: {
        yahoo: { ok: true, error: null },
        coingecko: { ok: true, error: null },
      },
      items: [],
    };

    const state = mapWatchlistDetailToScreenState(dto);
    expect(state.kind).toBe("empty");
  });

  it("preserves backend daily_change_percent verbatim without recalculating", () => {
    const dto: WatchlistDetailDto = {
      id: "01941a2b-0004-7000-8000-000000000004",
      name: "No Recalc",
      version: 2,
      created_at: "2026-12-30T03:00:00Z",
      provider_statuses: {
        yahoo: { ok: true, error: null },
        coingecko: { ok: true, error: null },
      },
      items: [
        {
          id: "01941a2b-0030-7000-8000-000000000030",
          asset_type: "stock",
          provider_id: "AAPL",
          symbol: "AAPL",
          name: "Apple Inc.",
          exchange_or_market: "NASDAQ",
          position: 0,
          added_at: "2026-12-30T03:01:00Z",
          latest_price: 200,
          latest_price_at: "2026-12-29T21:00:00Z",
          previous_price: 100,
          previous_price_at: "2026-12-28T21:00:00Z",
          daily_change_percent: 12.34,
          price_status: "ok",
          error_reason: null,
        },
      ],
    };

    const state = mapWatchlistDetailToScreenState(dto);
    expect(state.kind).toBe("ready");
    if (state.kind !== "ready") return;
    expect(state.partialBanner).toBeNull();
    expect(state.items[0].dailyChangePercent).toBe(12.34);
  });
});

describe("mapWatchlistListToScreenState & mapSearchResponse", () => {
  it("maps empty and non-empty watchlist summaries", () => {
    expect(mapWatchlistListToScreenState([])).toEqual({ kind: "empty" });
    const ready = mapWatchlistListToScreenState([
      {
        id: "01941a2b-0001-7000-8000-000000000001",
        name: "Core",
        version: 2,
        item_count: 3,
        created_at: "2026-12-30T00:00:00Z",
      },
    ]);
    expect(ready).toEqual({
      kind: "ready",
      watchlists: [
        {
          id: "01941a2b-0001-7000-8000-000000000001",
          name: "Core",
          version: 2,
          itemCount: 3,
          createdAt: "2026-12-30T00:00:00Z",
        },
      ],
    });
  });

  it("maps search results keeping BRK.B, ETH stock vs crypto, and provider warnings", () => {
    const dto: SearchResponseDto = {
      query: "ETH",
      results: [
        {
          asset_type: "stock",
          provider_id: "ETH",
          symbol: "ETH",
          name: "Grayscale Ethereum Mini Trust ETF",
          exchange_or_market: "NYSEArca",
        },
        {
          asset_type: "crypto",
          provider_id: "ethereum",
          symbol: "ETH",
          name: "Ethereum",
          exchange_or_market: "Rank #2",
        },
      ],
      provider_statuses: {
        yahoo: { ok: true, error: null },
        coingecko: { ok: false, error: "CoinGecko rate limited (429)" },
      },
    };

    const mapped = mapSearchResponse(dto);
    expect(mapped.results).toHaveLength(2);
    expect(mapped.results[0].assetType).toBe("stock");
    expect(mapped.results[1].assetType).toBe("crypto");
    expect(mapped.providerWarnings).toEqual(["CoinGecko: CoinGecko rate limited (429)"]);
  });
});
