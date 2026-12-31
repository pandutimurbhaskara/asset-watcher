set shell := ["zsh", "-cu"]

base_url := env_var_or_default("API_BASE_URL", "http://127.0.0.1:8000")
port := env_var_or_default("PORT", "8000")
py := "backend/.venv/bin/python"
pytest := "backend/.venv/bin/pytest"
uvicorn := "backend/.venv/bin/uvicorn"

# List all available recipes
default:
    @just --list

# Create backend/.venv (Python 3.12) and install dev dependencies
backend-setup:
    uv venv --python 3.12 backend/.venv
    uv pip install --python {{py}} -e "backend[dev]"

# Run FastAPI backend with auto-reload (Swagger at /docs)
backend-dev:
    cd backend && .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port {{port}} --log-level info

# Run backend with Yahoo Finance broken (for partial-failure testing & demo)
backend-dev-fail-yahoo:
    cd backend && YAHOO_BASE_URL=http://127.0.0.1:9 .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port {{port}} --log-level info

# Run backend with CoinGecko broken (for partial-failure testing & demo)
backend-dev-fail-coingecko:
    cd backend && COINGECKO_BASE_URL=http://127.0.0.1:9 .venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port {{port}} --log-level info

# Open Swagger UI in browser (checks that the backend is up first)
swagger:
    @curl -fsS {{base_url}}/health >/dev/null || (echo "Backend not reachable at {{base_url}}. Start it first with: just backend-dev" && exit 1)
    open {{base_url}}/docs

# Run all offline backend tests
backend-test *args:
    cd backend && .venv/bin/pytest -v {{args}}

# Export FastAPI OpenAPI schema to backend/openapi.json
openapi:
    cd backend && .venv/bin/python scripts/export_openapi.py

# Verify backend/openapi.json is up to date with current routes/models
openapi-check: openapi
    git diff --exit-code backend/openapi.json

# Run end-to-end backend smoke flow (search, CRUD, BRK.B, ETH, cache, E1 reorder, cleanup)
flow:
    {{py}} backend/scripts/smoke_flow.py --base-url {{base_url}}

# Run smoke flow and keep the created watchlist (handy before testing fail-yahoo/fail-coingecko)
flow-keep:
    {{py}} backend/scripts/smoke_flow.py --base-url {{base_url}} --keep

# Run E2 load check (20 stocks + 10 coins, Open #1 vs immediate Open #2; pass --keep to retain)
e2-check *args:
    {{py}} backend/scripts/smoke_flow.py --base-url {{base_url}} --e2 {{args}}

# Inspect a saved watchlist (e.g. `just watch <watchlist-id>`)
watch id:
    {{py}} backend/scripts/smoke_flow.py --base-url {{base_url}} --watch {{id}}

# Search stocks and crypto via running backend (e.g. `just search BRK.B`)
search query:
    {{py}} backend/scripts/smoke_flow.py --base-url {{base_url}} --search "{{query}}"

# Reset local SQLite database file
db-reset:
    rm -f backend/nanostreet.db backend/nanostreet.db-wal backend/nanostreet.db-shm
    @echo "Removed local backend/nanostreet.db*"

# Full backend pre-commit verification: offline tests + OpenAPI sync + git status
verify-backend: backend-test openapi-check
    git status -s

# Install mobile dependencies
mobile-setup:
    cd mobile && npm install

# Start Expo dev server (set EXPO_PUBLIC_API_BASE_URL for a physical phone)
mobile-dev:
    cd mobile && npm start

# Run offline mobile unit tests
mobile-test *args:
    cd mobile && npm test -- {{args}}

# Type-check mobile TypeScript
mobile-typecheck:
    cd mobile && npx tsc --noEmit

# Export backend/openapi.json and regenerate mobile TypeScript API types
api-sync: openapi
    cd mobile && npm run generate:api

# Verify OpenAPI schema and generated mobile types are in sync with zero drift
api-check: api-sync
    git diff --exit-code backend/openapi.json mobile/src/data/api/generated/

# Full-stack verification: backend tests, OpenAPI + mobile typegen sync, mobile typecheck & tests
verify-all: backend-test api-check mobile-typecheck mobile-test
    git status -s
