import { describe, expect, it } from "vitest";

import type { WatchlistItem } from "../src/features/watchlist/business/models";
import { getDisplayedItems } from "../src/features/watchlist/business/sorting";

function makeItem(overrides: Partial<WatchlistItem> & { id: number; position: number }): WatchlistItem {
  return {
    assetType: "stock",
    providerId: `SYM${overrides.id}`,
    symbol: `SYM${overrides.id}`,
    name: `Asset ${overrides.id}`,
    exchangeOrMarket: "NASDAQ",
    addedAt: "2026-12-30T00:00:00Z",
    latestPrice: 100,
    latestPriceAt: "2026-12-29T21:00:00Z",
    previousPrice: 99,
    previousPriceAt: "2026-12-28T21:00:00Z",
    dailyChangePercent: 1.0,
    priceStatus: "ok",
    errorReason: null,
    ...overrides,
  };
}

describe("getDisplayedItems", () => {
  it("sorts by daily change highest first, places nulls at the bottom, and preserves saved order", () => {
    const saved: WatchlistItem[] = [
      makeItem({ id: 1, position: 0, symbol: "DOWN", dailyChangePercent: -5.2 }),
      makeItem({ id: 2, position: 1, symbol: "MISSING_A", dailyChangePercent: null, priceStatus: "unavailable" }),
      makeItem({ id: 3, position: 2, symbol: "TOP", dailyChangePercent: 4.5 }),
      makeItem({ id: 4, position: 3, symbol: "TIE_A", dailyChangePercent: 1.0 }),
      makeItem({ id: 5, position: 4, symbol: "MISSING_B", dailyChangePercent: null, priceStatus: "partial" }),
      makeItem({ id: 6, position: 5, symbol: "TIE_B", dailyChangePercent: 1.0 }),
    ];

    const byChange = getDisplayedItems(saved, "daily_change_desc");
    expect(byChange.map((i) => i.symbol)).toEqual([
      "TOP",
      "TIE_A",
      "TIE_B",
      "DOWN",
      "MISSING_A",
      "MISSING_B",
    ]);

    // Switching back to saved order returns original custom order without mutation
    const backToSaved = getDisplayedItems(saved, "saved");
    expect(backToSaved.map((i) => i.symbol)).toEqual([
      "DOWN",
      "MISSING_A",
      "TOP",
      "TIE_A",
      "MISSING_B",
      "TIE_B",
    ]);
    expect(saved.map((i) => i.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
