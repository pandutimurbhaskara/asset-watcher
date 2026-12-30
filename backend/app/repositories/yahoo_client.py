from __future__ import annotations

import asyncio
from typing import Any
from urllib.parse import quote

import httpx

YAHOO_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json",
}


class UpstreamAssetNotFoundError(Exception):
    pass


class UpstreamUnavailableError(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def parse_retry_after(header_value: str | None, default_seconds: float) -> float:
    if header_value is None:
        return default_seconds
    try:
        parsed = float(header_value.strip())
    except ValueError:
        return default_seconds
    if parsed < 0:
        return default_seconds
    return min(parsed, 2.0)


class YahooClient:
    def __init__(
        self,
        http_client: httpx.AsyncClient,
        base_url: str,
        max_concurrency: int = 5,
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
                    self._request_counter["yahoo"] = self._request_counter.get("yahoo", 0) + 1
                try:
                    response = await self._http.get(url, params=params, headers=YAHOO_HEADERS)
                except httpx.TimeoutException as exc:
                    raise UpstreamUnavailableError("Yahoo Finance timed out") from exc
                except (httpx.HTTPError, httpx.InvalidURL) as exc:
                    raise UpstreamUnavailableError(f"Yahoo Finance request failed: {exc}") from exc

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
            raise UpstreamAssetNotFoundError("Stock not found on Yahoo Finance")
        if response.status_code == 429:
            raise UpstreamUnavailableError("Yahoo Finance rate limited (429)")
        if response.status_code >= 400:
            raise UpstreamUnavailableError(
                f"Yahoo Finance returned HTTP {response.status_code}"
            )

        try:
            payload = response.json()
        except ValueError as exc:
            raise UpstreamUnavailableError("Yahoo Finance returned non-JSON response") from exc

        if not isinstance(payload, dict):
            raise UpstreamUnavailableError("Yahoo Finance returned unexpected payload")
        return payload

    async def search(self, query: str) -> list[dict[str, Any]]:
        payload = await self._get_json(
            "/v1/finance/search",
            params={"q": query, "quotesCount": 10, "newsCount": 0},
        )
        quotes = payload.get("quotes")
        if not isinstance(quotes, list):
            return []
        return [q for q in quotes if isinstance(q, dict)]

    async def fetch_chart(self, provider_id: str) -> dict[str, Any]:
        quoted = quote(provider_id, safe="")
        payload = await self._get_json(
            f"/v8/finance/chart/{quoted}",
            params={"interval": "1d", "range": "5d"},
            not_found_as_missing_asset=True,
        )
        chart = payload.get("chart")
        if not isinstance(chart, dict):
            raise UpstreamUnavailableError("Invalid Yahoo chart response")
        error = chart.get("error")
        results = chart.get("result")
        if (not results) and isinstance(error, dict):
            code = str(error.get("code", "")).lower()
            if "not found" in code or "bad request" in code:
                raise UpstreamAssetNotFoundError(
                    str(error.get("description") or f"Unknown stock: {provider_id}")
                )
            raise UpstreamUnavailableError(
                str(error.get("description") or f"Yahoo Finance error ({error.get('code')})")
            )
        return payload
