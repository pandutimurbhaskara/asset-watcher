# Engineering Decisions

## 1. Asset Identity

Each saved asset is identified by `(asset_type, provider_id)` rather than ticker symbol: `("stock", canonical_yahoo_symbol)` (e.g., `("stock", "ETH")`, `("stock", "BRK-B")`) and `("crypto", coingecko_id)` (e.g., `("crypto", "ethereum")`). Tickers collide across asset classes (`ETH` ETF vs `ETH` coin) and across coins; enforcing `UNIQUE (watchlist_id, asset_type, provider_id)` in SQLite prevents collisions and rejects duplicates with `409 Conflict`.

For `BRK.B`, I normalize only US share-class dots (`^[A-Z]{1,5}\.[AB]$`) to `-` for Yahoo (`BRK-B`), display `BRK.B` to users, and leave international suffixes (`.L`, `.TO`, `.DE`, `.BK`) untouched. Row IDs use monotonic RFC 9562 UUIDv7 strings (`TEXT PRIMARY KEY`) so external IDs are non-enumerable, never reused after deletes (protecting E1 reorder checks), and remain creation-ordered.

## 2. Daily Change & Where It Can Mislead

Daily change is computed only in the backend as `((latest - previous) / previous) * 100` (returning `null` if either value is missing or `previous <= 0`) and shown as-is in `mobile/`:
- **Stocks (Yahoo `chart` `interval=1d&range=5d`):** latest price vs the previous distinct trading day's close in `exchangeTimezoneName` (avoiding duplicate intraday bars). *Can mislead:* across weekends/holidays the previous bar is 3–4 calendar days old, and pre/after-hours moves are excluded.
- **Crypto (CoinGecko `market_chart` `days=1`):** rolling ~24h change from earliest to latest valid price, with UTC timestamps for both. *Can mislead:* as the 24h window slides every ~5 minutes, a flat coin's daily % moves when a 24h-old spike drops out.

## 3. Measured Upstream Request Counts (E2)

With a 60s TTL cache (caching only `ok` quotes), `asyncio.shield` single-flight deduplication, and provider semaphores (`Yahoo: 5`, `CoinGecko: 2`):
- **20 stocks + 10 coins (offline E2 test, cold cache):** Open #1 = **30 requests** (`20` Yahoo + `10` CoinGecko); immediate Open #2 = **0 requests**. Three simultaneous cold opens make **1x** per asset; a failed (`429`) coin isn't cached and retries alone (`+1`) on Open #2.
- **Live backend:** `GET /watchlists/{id}` logs per-open counts (`watchlist_detail ... yahoo_requests=... coingecko_requests=...`). Cold open makes 1 request per uncached asset (e.g., `3` for a 3-asset list); immediate reopen makes **0**.

I used `/coins/{id}/market_chart` everywhere rather than mixing `/coins/markets`, which lacks `previous_price` and `previous_price_at`.

## 4. What AI Got Wrong & How I Noticed

1. **Yahoo `chartPreviousClose` sign flip:** AI suggested reading `meta.chartPreviousClose` from Yahoo `range=5d` as `previous_price`. Checking real captured `BRK-B` and `ETH` payloads showed it's the close *before the 5-day window* — turning `ETH` ETF's `-1.21%` drop into `+4.35%`. Comparing the last two distinct trading-day bars fixed it.
2. **Yahoo `User-Agent` `429` block:** AI used a full Chrome desktop `User-Agent` that passed mocks but immediately hit Yahoo `429` live; switching to `Mozilla/5.0` resolved it.

## 5. What I Skipped & Next Steps

- **Skipped:** Out-of-scope features (auth, charts, live streaming, watchlist rename, deployment), Redis/Postgres (SQLite WAL + `BEGIN IMMEDIATE` + in-memory cache keep clean-clone setup simple), and native drag-and-drop (Up/Down buttons work consistently across iOS/Android/Web).
- **Next:** React Native Testing Library screen tests, stale-while-revalidate background refresh, and Redis/Postgres if scaling beyond one process.
