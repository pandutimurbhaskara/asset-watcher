from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.dependencies import get_watchlist_service
from app.models.watchlists import (
    ReorderRequest,
    ReorderResponse,
    WatchlistCreate,
    WatchlistDetail,
    WatchlistItemAdded,
    WatchlistItemCreate,
    WatchlistSummary,
)
from app.repositories.watchlist_repo import (
    DuplicateAssetError,
    InvalidReorderPayloadError,
    ItemNotFoundError,
    ReorderConflictError,
    WatchlistNotFoundError,
)
from app.repositories.yahoo_client import (
    UpstreamAssetNotFoundError,
    UpstreamUnavailableError,
)
from app.services.watchlist_service import WatchlistService

router = APIRouter(prefix="/watchlists", tags=["watchlists"])


@router.post("", response_model=WatchlistSummary, status_code=status.HTTP_201_CREATED)
def create_watchlist(
    payload: WatchlistCreate,
    service: Annotated[WatchlistService, Depends(get_watchlist_service)],
) -> WatchlistSummary:
    return service.create_watchlist(payload.name)


@router.get("", response_model=list[WatchlistSummary])
def list_watchlists(
    service: Annotated[WatchlistService, Depends(get_watchlist_service)],
) -> list[WatchlistSummary]:
    return service.list_watchlists()


@router.delete("/{watchlist_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_watchlist(
    watchlist_id: int,
    service: Annotated[WatchlistService, Depends(get_watchlist_service)],
) -> Response:
    try:
        service.delete_watchlist(watchlist_id)
    except WatchlistNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{watchlist_id}", response_model=WatchlistDetail)
async def get_watchlist_detail(
    watchlist_id: int,
    service: Annotated[WatchlistService, Depends(get_watchlist_service)],
) -> WatchlistDetail:
    try:
        return await service.get_watchlist_detail(watchlist_id)
    except WatchlistNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post(
    "/{watchlist_id}/items",
    response_model=WatchlistItemAdded,
    status_code=status.HTTP_201_CREATED,
)
async def add_watchlist_item(
    watchlist_id: int,
    payload: WatchlistItemCreate,
    service: Annotated[WatchlistService, Depends(get_watchlist_service)],
) -> WatchlistItemAdded:
    try:
        return await service.add_item(watchlist_id, payload)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except (WatchlistNotFoundError, UpstreamAssetNotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DuplicateAssetError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except UpstreamUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=exc.reason
        ) from exc


@router.delete(
    "/{watchlist_id}/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT
)
def remove_watchlist_item(
    watchlist_id: int,
    item_id: int,
    service: Annotated[WatchlistService, Depends(get_watchlist_service)],
) -> Response:
    try:
        service.remove_item(watchlist_id, item_id)
    except (WatchlistNotFoundError, ItemNotFoundError) as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/{watchlist_id}/order", response_model=ReorderResponse)
def reorder_watchlist_items(
    watchlist_id: int,
    payload: ReorderRequest,
    service: Annotated[WatchlistService, Depends(get_watchlist_service)],
) -> ReorderResponse:
    try:
        return service.reorder_items(watchlist_id, payload)
    except InvalidReorderPayloadError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except WatchlistNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except ReorderConflictError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
