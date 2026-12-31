"""Public pages of a school's own website (*.meb.k12.tr): robots.txt first, at most 3 pages.

Extracts map coordinates and, when written on the page, student / teacher / classroom counts.
Only aggregate facts are kept; page text is returned for optional AI extraction and never stored.
"""

from __future__ import annotations

import re
import urllib.parse
from html.parser import HTMLParser
from typing import Any, Optional

from . import http

PAGES = ["", "tema/iletisim.php"]
COORD = re.compile(r"(?:[?&]q=|@|center=)(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})")
# Labelled form first: MEB school pages print "derslik sayısı 28 öğretmen sayısı 39 öğrenci sayısı 965",
# where a single leftmost regex would pair "28" with "öğretmen". "N öğrenci" is only a fallback.
COUNTS = {
    "students": (r"öğrenci\s*sayısı\s*[:\-]?\s*(\d{1,5})", r"(\d{1,5})\s*(?:adet\s*)?öğrenci(?:miz|si)?\b"),
    "teachers": (r"öğretmen\s*sayısı\s*[:\-]?\s*(\d{1,4})", r"(\d{1,4})\s*(?:adet\s*)?öğretmen(?:imiz|i)?\b"),
    "classrooms": (r"derslik\s*sayısı\s*[:\-]?\s*(\d{1,3})", r"(\d{1,3})\s*(?:adet\s*)?derslik"),
}


class _Text(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.parts: list[str] = []
        self._skip = 0

    def handle_starttag(self, tag: str, attrs: Any) -> None:
        if tag in ("script", "style", "noscript"):
            self._skip += 1

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style", "noscript") and self._skip:
            self._skip -= 1

    def handle_data(self, data: str) -> None:
        if not self._skip and data.strip():
            self.parts.append(data.strip())


def html_text(html: str) -> str:
    p = _Text()
    p.feed(html)
    return re.sub(r"\s+", " ", " ".join(p.parts))


def _count(text: str, patterns: tuple[str, ...]) -> Optional[int]:
    low = text.replace("İ", "i").lower()
    for pat in patterns:
        m = re.search(pat, low)
        if m:
            return int(m.group(1)) or None
    return None


def collect(url: str) -> dict[str, Any]:
    base = url if url.endswith("/") else url + "/"
    if urllib.parse.urlsplit(base).scheme not in ("http", "https"):
        raise ValueError("website must be http(s)")
    out: dict[str, Any] = {"pages": [], "skipped": None}
    texts, htmls = [], []
    for page in PAGES:
        u = urllib.parse.urljoin(base, page)
        blocked = http.robots_block(u)
        if blocked:
            out["skipped"] = blocked
            continue
        try:
            h = http.fetch(u).decode("utf-8", "replace")
        except http.FetchError:
            continue
        out["pages"].append(u)
        htmls.append(h)
        texts.append(html_text(h))
    joined_html, text = " ".join(htmls), " ".join(texts)
    m = COORD.search(joined_html)
    if m:
        lat, lon = float(m.group(1)), float(m.group(2))
        if 35 <= lat <= 43 and 25 <= lon <= 45:  # within Türkiye
            out["lat"], out["lon"] = lat, lon
    for k, pats in COUNTS.items():
        out[k] = _count(text, pats)
    out["text"] = text[:8000]
    return out
