from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
import time
from typing import Generic, TypeVar

T = TypeVar("T")
CacheKey = tuple[str, str]


@dataclass(frozen=True)
class _CacheEntry(Generic[T]):
    value: T
    expires_at: float


def _consume_unobserved_exception(task: asyncio.Task[object]) -> None:
    if not task.cancelled():
        task.exception()


class AsyncTTLCache(Generic[T]):
    def __init__(
        self,
        ttl_seconds: float,
        max_entries: int = 500,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._ttl_seconds = ttl_seconds
        self._max_entries = max(1, max_entries)
        self._clock = clock
        self._entries: dict[CacheKey, _CacheEntry[T]] = {}
        self._inflight: dict[CacheKey, asyncio.Task[T]] = {}

    def get(self, key: CacheKey) -> T | None:
        if self._ttl_seconds <= 0:
            return None
        entry = self._entries.get(key)
        if entry is None:
            return None
        if self._clock() >= entry.expires_at:
            self._entries.pop(key, None)
            return None
        return entry.value

    def set(self, key: CacheKey, value: T) -> None:
        if self._ttl_seconds <= 0:
            return
        now = self._clock()
        self._entries.pop(key, None)
        if len(self._entries) >= self._max_entries:
            self._evict_expired(now)
        while len(self._entries) >= self._max_entries:
            oldest_key = next(iter(self._entries))
            self._entries.pop(oldest_key, None)
        self._entries[key] = _CacheEntry(value=value, expires_at=now + self._ttl_seconds)

    def clear(self) -> None:
        self._entries.clear()

    def size(self) -> int:
        return len(self._entries)

    async def get_or_fetch(
        self,
        key: CacheKey,
        fetcher: Callable[[], Awaitable[T]],
        should_cache: Callable[[T], bool],
    ) -> T:
        cached = self.get(key)
        if cached is not None:
            return cached

        task = self._inflight.get(key)
        if task is None:
            task = asyncio.create_task(self._run_fetch(key, fetcher, should_cache))
            task.add_done_callback(_consume_unobserved_exception)
            self._inflight[key] = task

        return await asyncio.shield(task)

    async def _run_fetch(
        self,
        key: CacheKey,
        fetcher: Callable[[], Awaitable[T]],
        should_cache: Callable[[T], bool],
    ) -> T:
        try:
            value = await fetcher()
            if self._ttl_seconds > 0 and should_cache(value):
                self.set(key, value)
            return value
        finally:
            self._inflight.pop(key, None)

    def _evict_expired(self, now: float) -> None:
        expired = [k for k, entry in self._entries.items() if now >= entry.expires_at]
        for key in expired:
            self._entries.pop(key, None)
