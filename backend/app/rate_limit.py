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

from app.config import settings

_all_limiters: list["RateLimiter"] = []


class RateLimiter:
    # Limiter banata hai: window ke andar kitni requests allowed hain. Har key ke hits ek deque mein
    # rakhta hai, aur khud ko ek list mein jodta hai taaki tests saare limiters reset kar sakein.
    def __init__(self, limit: int, window_seconds: float) -> None:
        self.limit = limit
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()
        _all_limiters.append(self)

    # Sliding window ka main logic: window se purane hits hatao, phir dekho limit poori hui ya nahi.
    # Lock isliye hai kyunki kai threads ek saath requests handle karte hain.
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

    # Is limiter ke saare hits mita deta hai, jaise abhi tak koi request aayi hi na ho.
    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


# Tests ke liye: har test se pehle saare limiters khaali karta hai, taaki ek test ki requests agle
# test ki limit na kha jaayein.
def reset_all_limiters() -> None:
    """Used by tests so one test's requests don't count against the next."""
    for limiter in _all_limiters:
        limiter.reset()


# Request kis IP se aayi, woh batata hai. Rate limiting isi IP ko key banake requests ginta hai.
# Proxy ka header sirf tab maante hain jab CLIENT_IP_HEADER set ho, warna koi bhi nakli header
# bhej ke limit se bach jaata.
def client_ip(request: Request) -> str:
    """The visitor's address. Behind a host's proxy every request comes from the proxy, so
    CLIENT_IP_HEADER names the header where that host puts the real address."""
    if settings.client_ip_header:
        address = request.headers.get(settings.client_ip_header)
        if address:
            return address
    return request.client.host if request.client else "unknown"
