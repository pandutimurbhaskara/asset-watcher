# NanoStreet Watchlist Agent Rules

This repository holds two projects:
- `backend/`: Python, FastAPI, and SQLite.
- `mobile/`: Expo, React Native, and TypeScript.

Keep all code simple and easy to explain line by line.
Do not add extra abstractions or speculative features.

## 1. Architecture and Layering

### Backend (`backend/`)
- `backend/app/routers/`: Handle HTTP routes, status codes, request wiring, response wiring, and dependency injection only.
- Do not put business logic, SQL, or upstream HTTP calls in `backend/app/routers/`.
- `backend/app/services/`: Handle watchlist logic, asset normalization, daily change math, checks, and partial failures.
- `backend/app/repositories/`: Handle SQLite queries, Yahoo Finance calls, CoinGecko calls, caching, and throttling.
- `backend/app/models/`: Define Pydantic schemas for requests, responses, and domain models.

### Mobile (`mobile/`)
- `mobile/src/features/watchlist/presentation/`: Hold screens and UI components.
- `mobile/src/features/watchlist/business/`: Hold domain models and use cases.
- `mobile/src/features/watchlist/data/`: Map backend API responses into screen models and domain models.
- `mobile/src/features/watchlist/service/`: Call only the backend API.
- `mobile/src/infrastructure/http/`: Hold shared HTTP client settings.
- `mobile/src/data/api/generated/`: Hold TypeScript types generated from `backend/openapi.json`.
- Do not edit files in `mobile/src/data/api/generated/`.

## 2. Domain and API Rules

- **Mobile talks only to our backend:** Do not call Yahoo Finance or CoinGecko from `mobile/`.
- **Upstream base URLs:** Read `YAHOO_BASE_URL` and `COINGECKO_BASE_URL` from environment variables.
  Default `YAHOO_BASE_URL` to `https://query1.finance.yahoo.com`.
  Default `COINGECKO_BASE_URL` to `https://api.coingecko.com/api/v3`.
  Upstream tests may point these URLs at a fake server with awkward data or failures.
- **Asset identity:** Identify each asset by `(asset_type, provider_id)`.
  Treat `ETH` (crypto) and `ETH` (stock) as two distinct assets.
  Reject duplicate assets in the same watchlist.
  Reject unknown assets as errors.
- **Berkshire Hathaway Class B (`BRK.B`):** Let users search for `BRK.B`, save it, and see `BRK.B`.
  Normalize `BRK.B` to `BRK-B` only for Yahoo Finance requests.
- **No numeric fallback for missing values:** Return `null` for missing prices, timestamps, or daily changes.
  Do not substitute `0`, `0.0`, or synthetic numbers.
- **Partial upstream failures:** When Yahoo or CoinGecko fails, return the full saved watchlist.
  Set unavailable prices to `null`.
  Include explicit provider and item error details that explain what is missing and why.
  An upstream failure must never appear as an empty watchlist.
- **Daily change ownership:** Compute `daily_change_percent` in the backend.
  Include dates or timestamps for both `latest_price` and `previous_price`.
  Show `daily_change_percent` as-is in `mobile/`.
  Do not recalculate `daily_change_percent` in `mobile/`.
- **Mobile UI rules:**
  - Format prices so both a `$700,000` share and a sub-cent coin remain readable.
  - Make loading, empty, error, and partial-data states visually distinct.
  - Sort by daily change (highest first) without losing the saved custom order.

## 3. OpenAPI Contract Workflow

- Export the FastAPI OpenAPI schema to `backend/openapi.json`.
- Generate TypeScript types from `backend/openapi.json` into `mobile/src/data/api/generated/`.
- Use those generated types in the mobile API layer.
- After any change to `backend/app/models/` or `backend/app/routers/`, run the `sync-api-contract` skill.

## 4. Testing Rules

- **No live network calls in tests:** Backend and mobile tests must never call Yahoo Finance or CoinGecko.
- Write tests for high-risk behaviors instead of repeating the implementation:
  - Test Yahoo failure and CoinGecko failure separately in `backend/`.
  - Test mapping a partial-data response into the screen model in `mobile/`.
  - Test `BRK.B`, `ETH` stock versus crypto, `null` handling, safe reorder (E1), and caching (E2) when built.
- Save at least two JSON responses from live upstreams in `backend/tests/fixtures/`.
- Record the capture date and observed API quirks for each fixture.

## 5. Git and Submission Rules

- **Keep full commit history:** Make small, logical commits as work progresses.
  Do not squash commits, run `git rebase`, run `git commit --amend`, run `git reset --hard`, or force-push.
- **No `Co-authored-by` trailers:** Do not add `Co-authored-by:` lines or AI co-author lines to commit messages.
  Write plain, concise commit messages only.
- **No secrets or personal data:** Do not commit API keys, tokens, `.env` files, personal details, or SQLite `.db` files.
- **Keep scope tight:** Do not add login, deployment, live streaming prices, charts, watchlist renaming, or pixel-perfect styling.
