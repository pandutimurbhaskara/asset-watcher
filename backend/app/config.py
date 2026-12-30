from __future__ import annotations

from dataclasses import dataclass
import os

DEFAULT_YAHOO_BASE_URL = "https://query1.finance.yahoo.com"
DEFAULT_COINGECKO_BASE_URL = "https://api.coingecko.com/api/v3"


def _env_str(name: str, default: str) -> str:
    value = os.getenv(name)
    if value is None or not value.strip():
        return default
    return value.strip()


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return float(raw.strip())


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    return int(raw.strip())


@dataclass(frozen=True)
class Settings:
    yahoo_base_url: str = DEFAULT_YAHOO_BASE_URL
    coingecko_base_url: str = DEFAULT_COINGECKO_BASE_URL
    db_path: str = "./nanostreet.db"
    cache_ttl_seconds: float = 60.0
    upstream_timeout_seconds: float = 8.0
    yahoo_max_concurrency: int = 5
    coingecko_max_concurrency: int = 2
    cache_max_entries: int = 500
    retry_backoff_seconds: float = 0.5

    def __post_init__(self) -> None:
        object.__setattr__(self, "yahoo_base_url", self.yahoo_base_url.rstrip("/"))
        object.__setattr__(self, "coingecko_base_url", self.coingecko_base_url.rstrip("/"))

    @classmethod
    def from_env(cls) -> Settings:
        return cls(
            yahoo_base_url=_env_str("YAHOO_BASE_URL", DEFAULT_YAHOO_BASE_URL),
            coingecko_base_url=_env_str("COINGECKO_BASE_URL", DEFAULT_COINGECKO_BASE_URL),
            db_path=_env_str("DB_PATH", "./nanostreet.db"),
            cache_ttl_seconds=_env_float("CACHE_TTL_SECONDS", 60.0),
            upstream_timeout_seconds=_env_float("UPSTREAM_TIMEOUT_SECONDS", 8.0),
            yahoo_max_concurrency=_env_int("YAHOO_MAX_CONCURRENCY", 5),
            coingecko_max_concurrency=_env_int("COINGECKO_MAX_CONCURRENCY", 2),
            cache_max_entries=_env_int("CACHE_MAX_ENTRIES", 500),
            retry_backoff_seconds=_env_float("RETRY_BACKOFF_SECONDS", 0.5),
        )
