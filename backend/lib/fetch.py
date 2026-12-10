"""Safe outbound HTTP for the crawler: http(s) only, public IPs only (SSRF guard on every
redirect hop), size cap, timeouts, retry with backoff on 429/5xx. Responses are untrusted
data — callers only parse them, never execute or follow instructions inside them."""

import asyncio
import ipaddress
import socket
from urllib.parse import urljoin, urlparse

import httpx

UA = "Mozilla/5.0 (compatible; TrekNowBot/1.0; +trekking event aggregator; respects robots)"
MAX_BYTES = 4_000_000


class FetchError(Exception):
    pass


def _host_is_public(host: str) -> bool:
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        raise FetchError("DNS lookup failed")
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast or ip.is_unspecified:
            return False
    return True


def validate_public_url(url: str) -> str:
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise FetchError("Only http(s) URLs are allowed")
    if p.port not in (None, 80, 443):
        raise FetchError("Non-standard ports are blocked")
    return p.hostname


class Fetcher:
    def __init__(self, timeout: float = 20, retries: int = 2):
        self.client = httpx.AsyncClient(
            timeout=httpx.Timeout(timeout), headers={"User-Agent": UA, "Accept-Language": "en-IN,en;q=0.9"}
        )
        self.retries = retries
        self.requests_made = 0

    async def close(self):
        await self.client.aclose()

    async def get(self, url: str, data: dict | None = None) -> tuple[int, str, str]:
        """Returns (status, text, final_url). Raises FetchError on network/policy failure."""
        last_err = "unknown error"
        for attempt in range(self.retries + 1):
            cur = url
            try:
                for _hop in range(5):
                    host = validate_public_url(cur)
                    if not await asyncio.to_thread(_host_is_public, host):
                        raise FetchError("Blocked non-public address")
                    self.requests_made += 1
                    if data is not None:
                        resp = await self.client.post(cur, data=data, follow_redirects=False)
                    else:
                        resp = await self.client.get(cur, follow_redirects=False)
                    if resp.is_redirect and "location" in resp.headers:
                        cur = urljoin(cur, resp.headers["location"])
                        continue
                    break
                else:
                    raise FetchError("Too many redirects")
                if resp.status_code in (429, 500, 502, 503, 504) and attempt < self.retries:
                    wait = float(resp.headers.get("retry-after", "0") or 0) if resp.headers.get("retry-after", "").isdigit() else 0
                    await asyncio.sleep(max(wait, 1.5 * (attempt + 1)))
                    last_err = f"HTTP {resp.status_code}"
                    continue
                body = resp.content[:MAX_BYTES]
                return resp.status_code, body.decode(resp.encoding or "utf-8", errors="ignore"), cur
            except FetchError:
                raise
            except httpx.HTTPError as exc:
                last_err = f"{type(exc).__name__}: {exc}"[:200]
                if attempt < self.retries:
                    await asyncio.sleep(1.5 * (attempt + 1))
        raise FetchError(last_err)
