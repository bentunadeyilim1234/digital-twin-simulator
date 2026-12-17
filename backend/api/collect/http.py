"""Polite HTTP for the public-data collectors: identifying User-Agent, short timeout, robots.txt.

With TWIN_COLLECT_FIXTURES=1 every request is answered from ``fixtures/`` instead of the network
(used by the end-to-end test and for offline demos).
"""

from __future__ import annotations

import os
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from pathlib import Path
from typing import Optional

UA = "OkulHazirlikDijitalIkizi/1.0 (kamuya acik okul verisi toplayici; egitim amacli)"
TIMEOUT = 10
MAX_BYTES = 3_000_000
_FIX = Path(__file__).parent / "fixtures"


ALLOWED_SUFFIXES = (".meb.gov.tr", ".meb.k12.tr", ".open-meteo.com")


def host_allowed(url: str) -> bool:
    p = urllib.parse.urlsplit(url)
    return p.scheme == "https" and any(f".{p.hostname or ''}".endswith(s) for s in ALLOWED_SUFFIXES)


class _SafeRedirect(urllib.request.HTTPRedirectHandler):
    """Follow redirects only to the public sources the collectors are meant to read."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[no-untyped-def]
        if not host_allowed(newurl):
            raise FetchError(f"redirect to a non-allowed host blocked ({urllib.parse.urlsplit(newurl).hostname})", code)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_OPENER = urllib.request.build_opener(_SafeRedirect)


class FetchError(Exception):
    def __init__(self, msg: str, status: Optional[int] = None):
        super().__init__(msg)
        self.status = status


def _fixture(url: str) -> bytes:
    rules = [("okullar_ajax", "meb.json"), ("geocoding-api", "geocode.json"), ("air-quality-api", "air.json"),
             ("api.open-meteo.com", "forecast.json"), ("robots.txt", "robots.txt"), ("iletisim.php", "iletisim.html"),
             (".meb.k12.tr", "home.html")]
    for key, name in rules:
        if key in url:
            return (_FIX / name).read_bytes()
    raise FetchError(f"no fixture for {url}", 404)


def fetch(url: str, data: Optional[dict[str, str]] = None, timeout: float = TIMEOUT) -> bytes:
    """GET (or form POST when `data` is given). Raises FetchError on any failure."""
    if os.environ.get("TWIN_COLLECT_FIXTURES") == "1":
        return _fixture(url)
    if not host_allowed(url):
        raise FetchError(f"host not allowed: {url}")
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers={"User-Agent": UA, "Accept": "*/*", "X-Requested-With": "XMLHttpRequest"} if data else {"User-Agent": UA})
    try:
        with _OPENER.open(req, timeout=timeout) as r:
            out = r.read(MAX_BYTES + 1)
    except FetchError:
        raise
    except urllib.error.HTTPError as e:
        raise FetchError(f"HTTP {e.code} for {url}", e.code) from e
    except Exception as e:  # timeouts, DNS, TLS, connection resets
        raise FetchError(f"{type(e).__name__} for {url}") from e
    if len(out) > MAX_BYTES:
        raise FetchError(f"response too large for {url}")
    return out


def robots_block(url: str) -> Optional[str]:
    """Why `url` must not be fetched, or None when allowed.

    Standard semantics: missing robots.txt → allowed; 401/403 or a Disallow rule → "robots.txt";
    no answer at all (DNS, timeout, refused, 5xx) → "site unreachable" (also not crawled).
    """
    parts = urllib.parse.urlsplit(url)
    rp = urllib.robotparser.RobotFileParser()
    try:
        rp.parse(fetch(f"{parts.scheme}://{parts.netloc}/robots.txt").decode("utf-8", "replace").splitlines())
    except FetchError as e:
        if e.status in (401, 403):
            return "robots.txt"
        if e.status is not None and 400 <= e.status < 500:
            return None
        return "site unreachable"
    return None if rp.can_fetch(UA, url) else "robots.txt"


def robots_allows(url: str) -> bool:
    return robots_block(url) is None
