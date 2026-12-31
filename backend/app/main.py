from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import httpx

from app.config import Settings
from app.models.assets import PriceQuote
from app.repositories.cache import AsyncTTLCache
from app.repositories.coingecko_client import CoinGeckoClient
from app.repositories.db import init_db
from app.repositories.watchlist_repo import WatchlistRepository
from app.repositories.yahoo_client import YahooClient
from app.routers import health, search, watchlists
from app.services.search_service import SearchService
from app.services.watchlist_service import WatchlistService


def _configure_app_logging() -> None:
    app_logger = logging.getLogger("app")
    if app_logger.level == logging.NOTSET:
        app_logger.setLevel(logging.INFO)
    if not app_logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(levelname)s:     %(message)s"))
        app_logger.addHandler(handler)


def create_app(settings: Settings | None = None) -> FastAPI:
    _configure_app_logging()
    resolved_settings = settings or Settings.from_env()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        init_db(resolved_settings.db_path)
        request_counter: dict[str, int] = {"yahoo": 0, "coingecko": 0}
        price_cache: AsyncTTLCache[PriceQuote] = AsyncTTLCache(
            ttl_seconds=resolved_settings.cache_ttl_seconds,
            max_entries=resolved_settings.cache_max_entries,
        )
        metadata_cache: dict[tuple[str, str], dict[str, str | None]] = {}
        repo = WatchlistRepository(resolved_settings.db_path)

        async with httpx.AsyncClient(
            timeout=resolved_settings.upstream_timeout_seconds
        ) as http_client:
            yahoo_client = YahooClient(
                http_client=http_client,
                base_url=resolved_settings.yahoo_base_url,
                max_concurrency=resolved_settings.yahoo_max_concurrency,
                retry_backoff_seconds=resolved_settings.retry_backoff_seconds,
                request_counter=request_counter,
            )
            coingecko_client = CoinGeckoClient(
                http_client=http_client,
                base_url=resolved_settings.coingecko_base_url,
                max_concurrency=resolved_settings.coingecko_max_concurrency,
                retry_backoff_seconds=resolved_settings.retry_backoff_seconds,
                request_counter=request_counter,
            )
            app.state.settings = resolved_settings
            app.state.request_counter = request_counter
            app.state.price_cache = price_cache
            app.state.metadata_cache = metadata_cache
            app.state.watchlist_repo = repo
            app.state.search_service = SearchService(
                yahoo_client=yahoo_client,
                coingecko_client=coingecko_client,
                metadata_cache=metadata_cache,
            )
            app.state.watchlist_service = WatchlistService(
                repo=repo,
                yahoo_client=yahoo_client,
                coingecko_client=coingecko_client,
                price_cache=price_cache,
                metadata_cache=metadata_cache,
                request_counter=request_counter,
            )
            yield

    app = FastAPI(
        title="NanoStreet Watchlist API",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health.router)
    app.include_router(search.router)
    app.include_router(watchlists.router)
    return app


app = create_app()
