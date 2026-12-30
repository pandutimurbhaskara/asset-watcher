# NanoStreet Watchlist

Full-stack watchlist app with a Python/FastAPI/SQLite backend (`backend/`) and an Expo/React Native/TypeScript mobile app (`mobile/`). The backend reads market data from Yahoo Finance and CoinGecko; the mobile app talks exclusively to our backend using TypeScript types generated from `backend/openapi.json`.

## Prerequisites

- Python `3.11+` (tested on `3.12`)
- Node.js `20+` and `npm`
- Optional: `just` (convenience wrapper in [justfile](./justfile); not required)

## 1. Run the Backend

From a clean clone:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health check: `http://127.0.0.1:8000/health`
- Interactive Swagger UI: `http://127.0.0.1:8000/docs`

### Backend Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `YAHOO_BASE_URL` | `https://query1.finance.yahoo.com` | Yahoo Finance base URL |
| `COINGECKO_BASE_URL` | `https://api.coingecko.com/api/v3` | CoinGecko base URL |
| `DB_PATH` | `./nanostreet.db` | Local SQLite database path |
| `CACHE_TTL_SECONDS` | `60` | Price cache TTL (seconds) |
| `UPSTREAM_TIMEOUT_SECONDS` | `8.0` | Per-request upstream HTTP timeout |

To simulate a single upstream provider failing while keeping the saved watchlist visible:

```bash
cd backend
YAHOO_BASE_URL=http://127.0.0.1:9 .venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
```

(Or set `COINGECKO_BASE_URL=http://127.0.0.1:9` to fail CoinGecko instead.)

## 2. Run the Mobile App

In a second terminal:

```bash
cd mobile
npm install
npm start
```

- **iOS Simulator / Web:** connects to `http://127.0.0.1:8000` by default.
- **Android Emulator:** connects to `http://10.0.2.2:8000` by default.
- **Physical device (Expo Go):** start the backend on `0.0.0.0` (`uvicorn app.main:app --host 0.0.0.0 --port 8000`) and pass your machine's LAN IP:

```bash
cd mobile
EXPO_PUBLIC_API_BASE_URL=http://<YOUR_LAN_IP>:8000 npm start
```

## 3. Run the Tests (100% Offline)

Neither test suite makes live network calls to Yahoo Finance or CoinGecko.

### Backend tests

```bash
cd backend
.venv/bin/pytest -v
```

### Mobile typecheck and tests

```bash
cd mobile
npx tsc --noEmit
npm test
```

## 4. Regenerate OpenAPI Schema & Mobile Types

After changing any backend Pydantic model (`backend/app/models/`) or FastAPI route (`backend/app/routers/`):

```bash
cd backend
.venv/bin/python scripts/export_openapi.py
cd ../mobile
npm run generate:api
npx tsc --noEmit
npm test
```

Never hand-edit files in `mobile/src/data/api/generated/`.

## Optional Shortcuts (`justfile`)

If `just` is installed, run `just` to see shortcuts including `just backend-dev`, `just backend-dev-fail-yahoo`, `just swagger`, `just flow`, `just mobile-dev`, `just api-sync`, and `just verify-all`.
