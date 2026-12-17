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
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, headers={"User-Agent": UA, "Accept": "*/*", "X-Requested-With": "XMLHttpRequest"} if data else {"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:  # noqa: S310 (https URLs built by the collectors)
            out = r.read(MAX_BYTES + 1)
    except urllib.error.HTTPError as e:
        raise FetchError(f"HTTP {e.code} for {url}", e.code) from e
    except Exception as e:  # timeouts, DNS, TLS, connection resets
        raise FetchError(f"{type(e).__name__} for {url}") from e
    if len(out) > MAX_BYTES:
        raise FetchError(f"response too large for {url}")
    return out


def robots_allows(url: str) -> bool:
    """robots.txt check with standard semantics: missing file → allowed; 401/403 → nothing allowed."""
    parts = urllib.parse.urlsplit(url)
    rp = urllib.robotparser.RobotFileParser()
    try:
        rp.parse(fetch(f"{parts.scheme}://{parts.netloc}/robots.txt").decode("utf-8", "replace").splitlines())
    except FetchError as e:
        if e.status in (401, 403):
            return False
        if e.status is not None and 400 <= e.status < 500:
            return True
        return False  # unreachable site: do not crawl
    return rp.can_fetch(UA, url)
