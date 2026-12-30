from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.dependencies import get_search_service
from app.models.assets import SearchResponse
from app.services.search_service import SearchService

router = APIRouter(tags=["search"])


@router.get("/search", response_model=SearchResponse)
async def search_assets(
    q: Annotated[str, Query(min_length=1, description="Stock or crypto ticker or name")],
    service: Annotated[SearchService, Depends(get_search_service)],
) -> SearchResponse:
    if not q.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Query parameter 'q' must not be blank",
        )
    return await service.search(q)
