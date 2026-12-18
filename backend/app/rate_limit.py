"""A small in-memory rate limiter (sliding window).

It counts hits per key (for example, per IP address) and refuses once a key
has used up its allowance within the window. State lives in this process's
memory, which is enough for a single server; several servers would need a
shared store such as Redis.
"""

import time
from collections import defaultdict, deque
from threading import Lock

from fastapi import Request

_all_limiters: list["RateLimiter"] = []


class RateLimiter:
    def __init__(self, limit: int, window_seconds: float) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()
        _all_limiters.append(self)

    def allow(self, key: str) -> bool:
        """Record a hit for `key`; return False if the key is over its limit."""
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            while hits and now - hits[0] > self.window_seconds:
                hits.popleft()
            if len(hits) >= self.limit:
                return False
            hits.append(now)
            return True

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


def reset_all_limiters() -> None:
    """Used by tests so one test's requests don't count against the next."""
    for limiter in _all_limiters:
        limiter.reset()


def client_ip(request: Request) -> str:
    # Behind Render's proxy, uvicorn --proxy-headers puts the real client IP here.
    return request.client.host if request.client else "unknown"
