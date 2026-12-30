import { describe, expect, it } from "vitest";

import { HttpClient } from "../src/infrastructure/http/client";
import { WatchlistService } from "../src/features/watchlist/service/watchlistService";

describe("WatchlistService", () => {
  it("calls only our backend API endpoints with correct paths, methods, and JSON bodies", async () => {
    const recorded: Array<{ url: string; method: string; body: string | null }> = [];

    const stubFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? init.body : null;
      recorded.push({ url, method, body });

      if (method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (url.includes("/search")) {
        return new Response(
          JSON.stringify({
            query: "BRK.B",
            results: [],
            provider_statuses: { yahoo: { ok: true, error: null }, coingecko: { ok: true, error: null } },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith("/watchlists") && method === "GET") {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      if (url.endsWith("/watchlists") && method === "POST") {
        return new Response(
          JSON.stringify({ id: 1, name: "Core", version: 1, item_count: 0, created_at: "2026-12-30T00:00:00Z" }),
          { status: 201 },
        );
      }
      if (url.endsWith("/watchlists/1/items") && method === "POST") {
        return new Response(
          JSON.stringify({
            id: 10,
            watchlist_id: 1,
            watchlist_version: 2,
            asset_type: "stock",
            provider_id: "BRK-B",
            symbol: "BRK.B",
            name: "Berkshire Hathaway Inc.",
            exchange_or_market: "NYSE",
            position: 0,
            added_at: "2026-12-30T00:00:00Z",
          }),
          { status: 201 },
        );
      }
      if (url.endsWith("/watchlists/1/order") && method === "PUT") {
        return new Response(
          JSON.stringify({ watchlist_id: 1, version: 3, item_ids: [10] }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({
          id: 1,
          name: "Core",
          version: 3,
          created_at: "2026-12-30T00:00:00Z",
          provider_statuses: { yahoo: { ok: true, error: null }, coingecko: { ok: true, error: null } },
          items: [],
        }),
        { status: 200 },
      );
    };

    const service = new WatchlistService(new HttpClient("http://127.0.0.1:8000", 5000, stubFetch));

    await service.listWatchlists();
    await service.createWatchlist("Core");
    await service.searchAssets("BRK.B");
    await service.addItem(1, { asset_type: "stock", provider_id: "BRK-B", symbol: "BRK.B", name: "Berkshire Hathaway Inc." });
    await service.getWatchlistDetail(1);
    await service.reorderItems(1, { expected_version: 2, item_ids: [10] });
    await service.removeItem(1, 10);
    await service.deleteWatchlist(1);

    expect(recorded.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET http://127.0.0.1:8000/watchlists",
      "POST http://127.0.0.1:8000/watchlists",
      "GET http://127.0.0.1:8000/search?q=BRK.B",
      "POST http://127.0.0.1:8000/watchlists/1/items",
      "GET http://127.0.0.1:8000/watchlists/1",
      "PUT http://127.0.0.1:8000/watchlists/1/order",
      "DELETE http://127.0.0.1:8000/watchlists/1/items/10",
      "DELETE http://127.0.0.1:8000/watchlists/1",
    ]);

    expect(JSON.parse(recorded[1].body!)).toEqual({ name: "Core" });
    expect(JSON.parse(recorded[5].body!)).toEqual({ expected_version: 2, item_ids: [10] });
    expect(recorded.every((r) => !r.url.includes("yahoo") && !r.url.includes("coingecko"))).toBe(true);
  });
});
