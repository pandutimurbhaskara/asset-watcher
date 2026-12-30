import { describe, expect, it } from "vitest";

import type { WatchlistItem } from "../src/features/watchlist/business/models";
import {
  buildReorderPayload,
  describeError,
  isReorderConflict,
  moveItem,
} from "../src/features/watchlist/business/useCases";
import { ApiError } from "../src/infrastructure/http/client";

function makeItem(id: number, position: number): WatchlistItem {
  return {
    id,
    assetType: "stock",
    providerId: `S${id}`,
    symbol: `S${id}`,
    name: `Stock ${id}`,
    exchangeOrMarket: "NYSE",
    position,
    addedAt: "2026-12-30T00:00:00Z",
    latestPrice: 100,
    latestPriceAt: "2026-12-29T21:00:00Z",
    previousPrice: 99,
    previousPriceAt: "2026-12-28T21:00:00Z",
    dailyChangePercent: 1.0,
    priceStatus: "ok",
    errorReason: null,
  };
}

describe("moveItem & buildReorderPayload", () => {
  it("moves items cleanly without mutating the original array and handles bounds", () => {
    const items = [makeItem(10, 0), makeItem(20, 1), makeItem(30, 2)];

    expect(moveItem(items, 0, "up")).toBeNull();
    expect(moveItem(items, 2, "down")).toBeNull();
    expect(moveItem(items, -1, "down")).toBeNull();

    const movedUp = moveItem(items, 1, "up");
    expect(movedUp).not.toBeNull();
    expect(movedUp?.map((i) => [i.id, i.position])).toEqual([
      [20, 0],
      [10, 1],
      [30, 2],
    ]);

    const movedDown = moveItem(items, 1, "down");
    expect(movedDown?.map((i) => [i.id, i.position])).toEqual([
      [10, 0],
      [30, 1],
      [20, 2],
    ]);

    // Original unchanged
    expect(items.map((i) => [i.id, i.position])).toEqual([
      [10, 0],
      [20, 1],
      [30, 2],
    ]);

    expect(buildReorderPayload(4, movedUp!)).toEqual({
      expected_version: 4,
      item_ids: [20, 10, 30],
    });
  });
});

describe("isReorderConflict & describeError", () => {
  it("classifies 409 conflicts and extracts readable error messages", () => {
    const conflict = new ApiError({ status: 409, detail: "Watchlist was modified" });
    const outage = new ApiError({ status: 503, detail: "Yahoo unavailable" });
    const netErr = new ApiError({ status: null, detail: "Timed out", isNetworkError: true });

    expect(isReorderConflict(conflict)).toBe(true);
    expect(isReorderConflict(outage)).toBe(false);
    expect(isReorderConflict(netErr)).toBe(false);
    expect(isReorderConflict(new Error("boom"))).toBe(false);

    expect(describeError(conflict, "Fallback")).toBe("Watchlist was modified");
    expect(describeError(new Error("Something broke"), "Fallback")).toBe("Something broke");
    expect(describeError("raw", "Fallback")).toBe("Fallback");
  });
});
