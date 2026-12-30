from __future__ import annotations

import asyncio
from typing import Any
from urllib.parse import quote

import httpx

from app.repositories.yahoo_client import (
    UpstreamAssetNotFoundError,
    UpstreamUnavailableError,
    parse_retry_after,
)

COINGECKO_HEADERS = {
    "Accept": "application/json",
}


class CoinGeckoClient:
    def __init__(
        self,
        http_client: httpx.AsyncClient,
        base_url: str,
        max_concurrency: int = 2,
        retry_backoff_seconds: float = 0.5,
        request_counter: dict[str, int] | None = None,
    ) -> None:
        self._http = http_client
        self._base_url = base_url.rstrip("/")
        self._semaphore = asyncio.Semaphore(max(1, max_concurrency))
        self._retry_backoff_seconds = retry_backoff_seconds
        self._request_counter = request_counter

    async def _get_json(
        self,
        path: str,
        params: dict[str, Any] | None = None,
        *,
        not_found_as_missing_asset: bool = False,
    ) -> dict[str, Any]:
        url = f"{self._base_url}{path}"
        response: httpx.Response | None = None

        for attempt in range(2):
            async with self._semaphore:
                if self._request_counter is not None:
                    self._request_counter["coingecko"] = (
                        self._request_counter.get("coingecko", 0) + 1
                    )
                try:
                    response = await self._http.get(
                        url, params=params, headers=COINGECKO_HEADERS
                    )
                except httpx.TimeoutException as exc:
                    raise UpstreamUnavailableError("CoinGecko timed out") from exc
                except (httpx.HTTPError, httpx.InvalidURL) as exc:
                    raise UpstreamUnavailableError(f"CoinGecko request failed: {exc}") from exc

            if response.status_code == 429 and attempt == 0:
                delay = parse_retry_after(
                    response.headers.get("Retry-After"), self._retry_backoff_seconds
                )
                if delay > 0:
                    await asyncio.sleep(delay)
                continue
            break

        assert response is not None
        if response.status_code == 404 and not_found_as_missing_asset:
            raise UpstreamAssetNotFoundError("Coin not found on CoinGecko")
        if response.status_code == 429:
            raise UpstreamUnavailableError("CoinGecko rate limited (429)")
        if not (200 <= response.status_code < 300):
            raise UpstreamUnavailableError(
                f"CoinGecko returned HTTP {response.status_code}"
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise UpstreamUnavailableError("CoinGecko returned non-JSON response") from exc

        if not isinstance(payload, dict):
            raise UpstreamUnavailableError("CoinGecko returned unexpected payload")
        return payload

    async def search(self, query: str) -> list[dict[str, Any]]:
        payload = await self._get_json("/search", params={"query": query})
        coins = payload.get("coins")
        if not isinstance(coins, list):
            return []
        return [c for c in coins if isinstance(c, dict)]

    async def fetch_market_chart(self, provider_id: str) -> dict[str, Any]:
        quoted = quote(provider_id, safe="")
        payload = await self._get_json(
            f"/coins/{quoted}/market_chart",
            params={"vs_currency": "usd", "days": "1"},
            not_found_as_missing_asset=True,
        )
        if "error" in payload and payload["error"]:
            err_msg = str(payload["error"])
            if "not found" in err_msg.lower():
                raise UpstreamAssetNotFoundError(err_msg)
            raise UpstreamUnavailableError(f"CoinGecko error: {err_msg}")
        if not isinstance(payload.get("prices"), list):
            raise UpstreamUnavailableError("Invalid CoinGecko prices list")
        return payload
