from __future__ import annotations

import argparse
import sys
import time

import httpx


def _print_watchlist_detail(body: dict, elapsed_ms: float) -> None:
    statuses = body["provider_statuses"]
    print(
        f"Watchlist #{body['id']} ({body['name']}) v{body['version']} "
        f"[{elapsed_ms:.0f}ms] | yahoo={statuses['yahoo']} | coingecko={statuses['coingecko']}"
    )
    for item in body["items"]:
        pct = (
            f"{item['daily_change_percent']:+.3f}%"
            if item["daily_change_percent"] is not None
            else "null"
        )
        price = item["latest_price"] if item["latest_price"] is not None else "null"
        err = f" ({item['error_reason']})" if item["error_reason"] else ""
        print(
            f"  [{item['position']}] id={item['id']} {item['asset_type']:<6} "
            f"{item['symbol']:<6} ({item['provider_id']}) price={price} change={pct} "
            f"status={item['price_status']}{err}"
        )


def _run_search(client: httpx.Client, query: str) -> None:
    resp = client.get("/search", params={"q": query})
    resp.raise_for_status()
    body = resp.json()
    print(f"Search {query!r} -> {len(body['results'])} results | statuses={body['provider_statuses']}")
    for r in body["results"][:6]:
        print(
            f"  {r['asset_type']:<6} {r['symbol']:<6} provider_id={r['provider_id']:<18} "
            f"{r['name']} [{r['exchange_or_market']}]"
        )


def _run_watch(client: httpx.Client, watchlist_id: int) -> None:
    t0 = time.perf_counter()
    resp = client.get(f"/watchlists/{watchlist_id}")
    elapsed_ms = (time.perf_counter() - t0) * 1000
    print(f"GET /watchlists/{watchlist_id} -> HTTP {resp.status_code}")
    if resp.status_code != 200:
        print(resp.text)
        sys.exit(1)
    _print_watchlist_detail(resp.json(), elapsed_ms)


def _run_full_flow(client: httpx.Client, keep: bool) -> None:
    print("1. Health check")
    health = client.get("/health")
    health.raise_for_status()
    print("  OK:", health.json())

    print("\n2. Search BRK.B and ETH")
    _run_search(client, "BRK.B")
    _run_search(client, "ETH")

    print("\n3. Create watchlist and add BRK.B, ETH (stock), ETH (crypto)")
    wl = client.post("/watchlists", json={"name": "Smoke Flow"}).json()
    wl_id = wl["id"]
    print(f"  Created watchlist #{wl_id} (v{wl['version']})")

    to_add = [
        {"asset_type": "stock", "provider_id": "BRK.B"},
        {"asset_type": "stock", "provider_id": "ETH"},
        {"asset_type": "crypto", "provider_id": "ethereum", "symbol": "ETH", "name": "Ethereum"},
    ]
    added_ids: list[int] = []
    version = wl["version"]
    for item in to_add:
        r = client.post(f"/watchlists/{wl_id}/items", json=item)
        print(f"  POST /items {item['asset_type']}:{item['provider_id']} -> HTTP {r.status_code}")
        if r.status_code == 201:
            data = r.json()
            added_ids.append(data["id"])
            version = data["watchlist_version"]
        else:
            print("   ", r.text)

    print("\n4. Open watchlist twice (Open #1 vs cached Open #2)")
    for label in ("Open #1", "Open #2 (cached)"):
        t0 = time.perf_counter()
        resp = client.get(f"/watchlists/{wl_id}")
        elapsed_ms = (time.perf_counter() - t0) * 1000
        print(f"  {label}: HTTP {resp.status_code}")
        _print_watchlist_detail(resp.json(), elapsed_ms)

    if len(added_ids) >= 2:
        print("\n5. Safe reorder (E1): valid reorder + stale-version 409 check")
        reversed_ids = list(reversed(added_ids))
        ok_reorder = client.put(
            f"/watchlists/{wl_id}/order",
            json={"expected_version": version, "item_ids": reversed_ids},
        )
        print(f"  Valid reorder (expected v{version}) -> HTTP {ok_reorder.status_code} {ok_reorder.json()}")

        stale_reorder = client.put(
            f"/watchlists/{wl_id}/order",
            json={"expected_version": version, "item_ids": added_ids},
        )
        print(
            f"  Stale reorder (reusing old v{version}) -> HTTP {stale_reorder.status_code} "
            f"{stale_reorder.json()['detail']}"
        )

    if keep:
        print(f"\n6. Kept watchlist #{wl_id}. Inspect anytime with: just watch {wl_id}")
    else:
        print(f"\n6. Cleanup: deleting temporary watchlist #{wl_id}")
        del_resp = client.delete(f"/watchlists/{wl_id}")
        print(f"  DELETE /watchlists/{wl_id} -> HTTP {del_resp.status_code}")


def main() -> None:
    parser = argparse.ArgumentParser(description="NanoStreet backend smoke flow runner")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--keep", action="store_true", help="Keep created watchlist instead of deleting")
    parser.add_argument("--watch", type=int, help="Fetch and print a single watchlist by ID")
    parser.add_argument("--search", type=str, help="Run a single search query")
    args = parser.parse_args()

    try:
        with httpx.Client(base_url=args.base_url.rstrip("/"), timeout=15.0) as client:
            if args.watch is not None:
                _run_watch(client, args.watch)
            elif args.search is not None:
                _run_search(client, args.search)
            else:
                _run_full_flow(client, keep=args.keep)
    except httpx.ConnectError:
        print(f"Could not connect to {args.base_url}. Start the backend first with: just backend-dev")
        sys.exit(1)


if __name__ == "__main__":
    main()
