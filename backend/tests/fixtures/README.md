# Captured Upstream API Fixtures

All fixtures in this directory were captured directly from the live Yahoo Finance and CoinGecko public APIs on **2026-12-30** (`UTC`). Automated tests load these files locally and never make live network calls.

## 1. `yahoo_chart_brk_b.json`

- **Captured:** `2026-12-30`
- **URL:** `https://query1.finance.yahoo.com/v8/finance/chart/BRK-B?interval=1d&range=5d`
- **Headers:** `User-Agent: Mozilla/5.0`, `Accept: application/json`
- **Observed quirks & design impact:**
  1. **Dot-class symbol requirement:** Yahoo requires `BRK-B` in the path; requesting `BRK.B` returns `Not Found`. We normalize US dot-class tickers (`BRK.B` -> `BRK-B`) for Yahoo requests while displaying `BRK.B` to users.
  2. **`meta.chartPreviousClose` is 5 trading days old, NOT yesterday's close:** In this response, `regularMarketPrice` is `590.88`, the previous trading day's close (`close[-2]`) is `589.1900024414062` (`+0.29%`), whereas `meta.chartPreviousClose` is `577.74` (`+2.27%`, the close before the 5-day window), and `meta.previousClose` is absent. Using `chartPreviousClose` would compute a 5-day return as a daily change and has no timestamp. Therefore we derive daily change from the last two distinct trading days in `timestamp`/`close` (deduplicated in `meta.exchangeTimezoneName`), never from `chartPreviousClose`.
  3. **Rate-limit responses are HTML:** Burst requests to Yahoo return HTTP `429` with `Content-Type: text/html` (`Too Many Requests`), so our client checks HTTP status before calling `.json()` and limits concurrency with a semaphore.

## 2. `yahoo_search_eth.json`

- **Captured:** `2026-12-30`
- **URL:** `https://query1.finance.yahoo.com/v1/finance/search?q=ETH&quotesCount=10&newsCount=0`
- **Headers:** `User-Agent: Mozilla/5.0`, `Accept: application/json`
- **Observed quirks & design impact:**
  1. **Non-equity noise in Yahoo search:** Searching `ETH` returns `CRYPTOCURRENCY` (`ETH-USD`, `USDE29470-USD`) and `FUTURE` (`ETH=F`, `CU=F`, `MET=F`, `EBR=F`, `EEM=F`) quotes. Without filtering `quoteType`, Yahoo crypto pairs would appear tagged as `"stock"`.
  2. **Missing exact ETF match in search:** The actual NYSEArca `ETH` ETF (`Grayscale Ethereum Mini Trust ETF`) exists on `/v8/finance/chart/ETH`, yet Yahoo's `/v1/finance/search?q=ETH` omits it. Our `SearchService` filters Yahoo search to `EQUITY`/`ETF` (or missing `quoteType` for minimal fake servers) and performs a single exact-ticker fallback lookup on `/v8/finance/chart/{symbol}` when a short ticker query is missing from Yahoo's search list.

## 3. `coingecko_market_chart_ethereum.json`

- **Captured:** `2026-12-30`
- **URL:** `https://api.coingecko.com/api/v3/coins/ethereum/market_chart?vs_currency=usd&days=1`
- **Headers:** `Accept: application/json`
- **Observed quirks & design impact:**
  1. **Timestamps are Unix milliseconds, not seconds:** Unlike Yahoo's Unix-second timestamps, `prices` entries are `[timestamp_ms, price]` (289 points spaced ~5 minutes apart spanning ~24 hours).
  2. **No `symbol` or `name` in payload:** The response contains only `prices`, `market_caps`, and `total_volumes`. When adding a crypto item with a minimal `{asset_type, provider_id}` request, the backend cannot read `symbol`/`name` from `market_chart` and instead checks a recent search-metadata cache or falls back cleanly to derived values.
  3. **Single consistent daily-change definition:** Because `market_chart` gives exact timestamps for both the earliest (~24h ago) and latest points, we use it consistently for every coin rather than mixing in `/coins/markets` (which lacks `previous_price` and `previous_price_at`).
