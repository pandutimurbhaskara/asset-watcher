---
name: sync-api-contract
description: >-
  Use this skill after any change to backend Pydantic models or FastAPI routes.
  It exports backend/openapi.json, regenerates mobile types, and checks mobile compilation.
---

# Sync OpenAPI Contract

Keep `backend/openapi.json` and `mobile/src/data/api/generated/` in sync after every backend API change.

## Steps

1. **Export `backend/openapi.json`**
   - Run the OpenAPI export script in `backend/` (for example `python3 scripts/export_openapi.py` in the virtualenv).
   - Check that `backend/openapi.json` holds valid OpenAPI 3.x JSON.
   - Check that `backend/openapi.json` matches the changed routes and schemas.

2. **Regenerate mobile types**
   - Run the mobile codegen script from `mobile/` (check `mobile/package.json` for the command, such as `npm run generate:api`).
   - Do not edit files in `mobile/src/data/api/generated/`.

3. **Change mobile consumers**
   - Change API calls in `mobile/src/features/watchlist/service/` when endpoints or parameters change.
   - Change mappers in `mobile/src/features/watchlist/data/` to keep `null` values intact.
   - Do not recalculate `daily_change_percent` in `mobile/`.
   - Change models in `mobile/src/features/watchlist/business/` and screens in `mobile/src/features/watchlist/presentation/` when needed.

4. **Check both projects**
   - Run `npx tsc --noEmit` in `mobile/`.
   - Run the mobile test suite.
   - Check that partial-data mapping tests pass.
   - Run `pytest` in `backend/`.
   - Check that no test makes live network calls.
   - Run `git status` and `git diff --stat`.
   - Check that `backend/openapi.json` and `mobile/src/data/api/generated/` change together.
