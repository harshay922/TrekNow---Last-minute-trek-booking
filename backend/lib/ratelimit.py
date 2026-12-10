"""Tiny in-memory sliding-window rate limiter (per client IP + bucket)."""

import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

_hits: dict[str, deque] = defaultdict(deque)


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def check(key: str, limit: int, window: float = 60.0) -> bool:
    now = time.monotonic()
    q = _hits[key]
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= limit:
        return False
    q.append(now)
    return True


def limiter(bucket: str, limit: int, window: float = 60.0):
    def dep(request: Request):
        if not check(f"{bucket}:{client_ip(request)}", limit, window):
            raise HTTPException(status_code=429, detail="Too many requests — please slow down and try again shortly.")
    return dep
