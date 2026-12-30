---
name: verify-watchlist
description: >-
  Use this skill before a milestone commit, live-session finish, or demo recording.
  It checks tests, OpenAPI sync, upstream failures, and git hygiene.
---

# Check Watchlist App

Run this checklist before you mark a feature or milestone ready.

## Steps

1. **Run offline backend tests**
   - Run `pytest` in `backend/`.
   - Check that all tests pass without live calls to Yahoo Finance or CoinGecko.
   - Check that separate tests cover Yahoo failure and CoinGecko failure.
   - Check that both failure tests return saved items with `null` prices instead of `0` or an empty list.

2. **Check OpenAPI schema and generated mobile types**
   - Run the OpenAPI export script in `backend/`.
   - Check that `git diff backend/openapi.json` is empty.
   - Run the typegen script in `mobile/`.
   - Check that `git diff mobile/src/data/api/generated/` is empty.
   - If either diff is non-empty, run the `sync-api-contract` skill first.

3. **Run mobile typecheck and tests**
   - Run `npx tsc --noEmit` in `mobile/`.
   - Run the mobile test command in `mobile/`.
   - Check that partial-data mapping tests pass.
   - Check that no file in `mobile/` calls Yahoo or CoinGecko or recalculates `daily_change_percent`.

4. **Test upstream failure handling (end-to-end or before demo)**
   - Start the backend with one broken provider URL, such as `YAHOO_BASE_URL=http://127.0.0.1:9` or `COINGECKO_BASE_URL=http://127.0.0.1:9`.
   - Call `GET /watchlists/{id}` on a watchlist that holds both stocks and crypto.
   - Check that HTTP status is `200` and `items` is not empty.
   - Check that items from the healthy provider show real prices and timestamps.
   - Check that items from the failed provider show `null` prices and explicit error details.

5. **Check git hygiene**
   - Run `git status` and `git diff --staged`.
   - Check that staged files include no secrets, `.env` files, personal details, `.pdf` files, or `.db` files.
   - Commit without squashing, amending, or adding `Co-authored-by:` trailers.
