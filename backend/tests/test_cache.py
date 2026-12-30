import asyncio

import pytest

from app.repositories.cache import AsyncTTLCache


def test_cache_hits_within_ttl_and_expires_after_ttl() -> None:
    now = 100.0
    cache: AsyncTTLCache[str] = AsyncTTLCache(ttl_seconds=60.0, clock=lambda: now)
    calls = 0

    async def fetch() -> str:
        nonlocal calls
        calls += 1
        return f"val-{calls}"

    async def run() -> None:
        nonlocal now
        v1 = await cache.get_or_fetch(("yahoo", "AAPL"), fetch, should_cache=lambda _: True)
        now = 159.9
        v2 = await cache.get_or_fetch(("yahoo", "AAPL"), fetch, should_cache=lambda _: True)
        now = 160.0
        v3 = await cache.get_or_fetch(("yahoo", "AAPL"), fetch, should_cache=lambda _: True)
        assert (v1, v2, v3) == ("val-1", "val-1", "val-2")
        assert calls == 2

    asyncio.run(run())


def test_ttl_zero_disables_caching() -> None:
    cache: AsyncTTLCache[int] = AsyncTTLCache(ttl_seconds=0.0)
    calls = 0

    async def fetch() -> int:
        nonlocal calls
        calls += 1
        return calls

    async def run() -> None:
        v1 = await cache.get_or_fetch(("yahoo", "AAPL"), fetch, should_cache=lambda _: True)
        v2 = await cache.get_or_fetch(("yahoo", "AAPL"), fetch, should_cache=lambda _: True)
        assert (v1, v2) == (1, 2)
        assert cache.size() == 0

    asyncio.run(run())


def test_non_cacheable_results_and_exceptions_are_never_cached() -> None:
    cache: AsyncTTLCache[str] = AsyncTTLCache(ttl_seconds=60.0)
    attempts = 0

    async def flaky() -> str:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return "unavailable"
        if attempts == 2:
            raise RuntimeError("boom")
        return "ok"

    async def run() -> None:
        r1 = await cache.get_or_fetch(("yahoo", "AAPL"), flaky, should_cache=lambda v: v == "ok")
        assert r1 == "unavailable"
        assert cache.size() == 0

        with pytest.raises(RuntimeError, match="boom"):
            await cache.get_or_fetch(("yahoo", "AAPL"), flaky, should_cache=lambda v: v == "ok")
        assert cache.size() == 0

        r3 = await cache.get_or_fetch(("yahoo", "AAPL"), flaky, should_cache=lambda v: v == "ok")
        r4 = await cache.get_or_fetch(("yahoo", "AAPL"), flaky, should_cache=lambda v: v == "ok")
        assert (r3, r4) == ("ok", "ok")
        assert attempts == 3

    asyncio.run(run())


def test_concurrent_requests_share_single_inflight_fetch() -> None:
    cache: AsyncTTLCache[str] = AsyncTTLCache(ttl_seconds=60.0)
    calls = 0

    async def run() -> None:
        gate = asyncio.Event()

        async def fetch() -> str:
            nonlocal calls
            calls += 1
            await gate.wait()
            return "shared"

        tasks = [
            asyncio.create_task(
                cache.get_or_fetch(("coingecko", "ethereum"), fetch, should_cache=lambda _: True)
            )
            for _ in range(5)
        ]
        await asyncio.sleep(0)
        gate.set()
        results = await asyncio.gather(*tasks)
        assert results == ["shared"] * 5
        assert calls == 1

    asyncio.run(run())


def test_cancelling_one_waiter_does_not_break_sibling_waiter() -> None:
    cache: AsyncTTLCache[str] = AsyncTTLCache(ttl_seconds=60.0)

    async def run() -> None:
        started = asyncio.Event()
        release = asyncio.Event()

        async def fetch() -> str:
            started.set()
            await release.wait()
            return "alive"

        waiter_a = asyncio.create_task(
            cache.get_or_fetch(("yahoo", "BRK-B"), fetch, should_cache=lambda _: True)
        )
        await started.wait()
        waiter_b = asyncio.create_task(
            cache.get_or_fetch(("yahoo", "BRK-B"), fetch, should_cache=lambda _: True)
        )
        await asyncio.sleep(0)

        waiter_a.cancel()
        with pytest.raises(asyncio.CancelledError):
            await waiter_a

        release.set()
        assert await waiter_b == "alive"

    asyncio.run(run())


def test_evicts_oldest_when_max_entries_exceeded() -> None:
    now = 0.0
    cache: AsyncTTLCache[int] = AsyncTTLCache(ttl_seconds=60.0, max_entries=2, clock=lambda: now)
    cache.set(("yahoo", "A"), 1)
    now = 1.0
    cache.set(("yahoo", "B"), 2)
    now = 2.0
    cache.set(("yahoo", "C"), 3)

    assert cache.size() == 2

    async def run() -> None:
        called = False

        async def fetch_a() -> int:
            nonlocal called
            called = True
            return 99

        val_a = await cache.get_or_fetch(("yahoo", "A"), fetch_a, should_cache=lambda _: True)
        assert called is True
        assert val_a == 99

    asyncio.run(run())
