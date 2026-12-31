# Engineering Decisions

## 1. Asset Identity

Every saved asset is uniquely identified by `(asset_type, provider_id)`:
- **Stocks:** `asset_type = "stock"`, canonical Yahoo symbol as `provider_id` (e.g. `("stock", "ETH")` for the Grayscale Ethereum Mini Trust ETF, `("stock", "BRK-B")` for Berkshire Hathaway Class B).
- **Crypto:** `asset_type = "crypto"`, lowercase CoinGecko coin ID as `provider_id` (e.g. `("crypto", "ethereum")`).

Ticker symbols alone collide across asset classes (`ETH` the ETF vs `ETH` the coin) and even within crypto (multiple coins share tickers). Using `(asset_type, provider_id)` enforced by SQLite `UNIQUE (watchlist_id, asset_type, provider_id)` eliminates collisions while rejecting duplicates cleanly with `409 Conflict`. Row surrogate IDs use monotonic RFC 9562 UUIDv7 strings (`TEXT PRIMARY KEY`) so external IDs are non-enumerable, never reused after deletion, and remain chronologically sortable. For `BRK.B`, we normalize only US share-class tickers (`^[A-Z]{1,5}\.[AB]$`) to `-` for Yahoo requests (`BRK-B`) and display `BRK.B` to users, leaving non-US exchange suffixes (`.L`, `.TO`, `.DE`, `.BK`) untouched.

## 2. Daily Change Definition & Where It Can Mislead

Daily change is computed solely in the backend as `((latest_price - previous_price) / previous_price) * 100` (returning `null` whenever either price is missing or `previous_price <= 0`) and rendered verbatim in `mobile/`.

- **Stocks (Yahoo `/v8/finance/chart/{symbol}?interval=1d&range=5d`):** Latest regular trading price vs the previous distinct trading day's close (grouped by `meta.exchangeTimezoneName` so duplicate same-day intraday bars never mask yesterday's close). Both `latest_price_at` and `previous_price_at` are returned in UTC ISO-8601.
  - *Where this can mislead:* Across weekends or market holidays, "previous trading day" is 3–4 calendar days ago (e.g., Monday vs Friday), and pre-market/after-hours moves are not reflected.
- **Crypto (CoinGecko `/coins/{id}/market_chart?vs_currency=usd&days=1`):** Rolling ~24-hour change comparing the last valid point in `prices` against the earliest valid point (~24h prior), with exact UTC timestamps for both.
  - *Where this can mislead:* Because a 24h rolling window shifts every ~5 minutes rather than resetting at midnight UTC, a coin's daily change can swing even if its current price is flat when a spike 24 hours earlier drops out of the window.

## 3. Measured Upstream Request Counts (E2)

Using an in-memory bounded monotonic TTL cache (`CACHE_TTL_SECONDS=60`, caching only `price_status == "ok"`), single-flight in-flight deduplication (`asyncio.shield`), and per-provider semaphores (`Yahoo: 5`, `CoinGecko: 2`):
- **20 stocks + 10 coins (automated E2 test, cold cache):** First open = **30 upstream requests** (`20` Yahoo + `10` CoinGecko); immediate second open = **0 upstream requests** (`0` Yahoo + `0` CoinGecko). Three simultaneous cold opens make **1** upstream request per asset (never 3x), and a failed item is never cached so it retries alone on the next open.
- **Live 3-asset watchlist (`BRK.B`, `ETH` stock, `ETH` crypto):** First cold open = **3 requests** (`2` Yahoo + `1` CoinGecko); immediate second open = **0 requests**.

We intentionally used `/coins/{id}/market_chart` everywhere rather than mixing in `/coins/markets`: `/coins/markets` does not provide `previous_price` or `previous_price_at`, which would create two incompatible pricing definitions depending on watchlist size and send wasted `404` calls to fake upstreams that only implement `/market_chart`.

## 4. What AI Got Wrong & How I Noticed

1. **Yahoo `range=5d` `chartPreviousClose` trap:** The initial backend plan suggested reading `meta.chartPreviousClose` from Yahoo `range=5d` as `previous_price`. Capturing real Yahoo `BRK-B` and `ETH` responses proved `chartPreviousClose` is the close *before the 5-day window* — on `ETH` ETF it turned a `-1.21%` daily drop into `+4.35%` (wrong sign). Fixing the parser to compare the last two distinct trading-day bars resolved it.
2. **Yahoo `User-Agent` 429 block:** AI initially wrote a full Chrome desktop `User-Agent` string in `yahoo_client.py`. Offline mocked tests passed, but running a live smoke test immediately hit Yahoo `HTTP 429` (`Too Many Requests`), whereas minimal `User-Agent: Mozilla/5.0` returned `HTTP 200` reliably.

## 5. What Was Skipped & Next Steps

- **Skipped:** Out-of-scope items (login, charts, live streaming, watchlist renaming, deployment), external Redis/Postgres services (SQLite WAL + `BEGIN IMMEDIATE` + in-memory cache keep clean-clone setup effortless), and native drag-and-drop gesture libraries (using Up/Down reorder buttons works consistently across iOS/Android/Web without native-module friction).
- **Next steps:** Add React Native Testing Library screen-level tests, add stale-while-revalidate caching so users get instant responses while refreshing expired quotes in the background, and move cache/storage to Redis/Postgres if scaling beyond a single process.
