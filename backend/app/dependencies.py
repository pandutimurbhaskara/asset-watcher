from __future__ import annotations

from fastapi import Request

from app.services.search_service import SearchService
from app.services.watchlist_service import WatchlistService


def get_search_service(request: Request) -> SearchService:
    return request.app.state.search_service


def get_watchlist_service(request: Request) -> WatchlistService:
    return request.app.state.watchlist_service
