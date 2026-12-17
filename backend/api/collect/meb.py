"""MEB "Okullar ve Diğer Kurumlar" public list (www.meb.gov.tr/baglantilar/okullar).

The page fills its table from a DataTables-style POST endpoint. Rows carry the school name as
"İL - İLÇE - Okul Adı", the school site host (``HOST`` → https://HOST.meb.k12.tr/) and an internal
path ``YOL`` (il/ilçe/kurum code). Results are cached per province for 30 days in ``meb_cache``.
shortcut: request field names follow public documentation of the page; verify live in the
network-enabled environment and adjust `_form` if the ministry changes the page.
"""

from __future__ import annotations

import json
from typing import Any, Optional

from api import db

from . import http

URL = "https://www.meb.gov.tr/baglantilar/okullar/okullar_ajax.php"
PAGE = 1000
MAX_PAGES = 20
CACHE_S = 30 * 24 * 3600

KINDS = {"ilkokulu": "ilkokul", "ortaokulu": "ortaokul", "lisesi": "lise"}


def tr_lower(s: str) -> str:
    return s.replace("İ", "i").replace("I", "ı").lower()


def kind_of(name: str) -> Optional[str]:
    low = tr_lower(name)
    for suffix, kind in KINDS.items():
        if suffix in low:
            return kind
    return None


def _form(il: int, start: int) -> dict[str, str]:
    return {"draw": "1", "start": str(start), "length": str(PAGE), "ILKODU": str(il), "ILCEKODU": "0", "il": str(il), "ilce": "0"}


def parse_rows(payload: Any) -> tuple[list[dict[str, Any]], Optional[int]]:
    """Tolerant parser: rows may be objects (OKUL_ADI/HOST/YOL) or arrays ([name, host, path, ...])."""
    rows = payload.get("data", []) if isinstance(payload, dict) else payload if isinstance(payload, list) else []
    total = payload.get("recordsTotal") if isinstance(payload, dict) else None
    out = []
    for r in rows:
        if isinstance(r, dict):
            raw, host, path = r.get("OKUL_ADI") or r.get("okul_adi") or "", r.get("HOST") or "", r.get("YOL") or ""
        elif isinstance(r, list) and r:
            raw, host, path = str(r[0]), str(r[1]) if len(r) > 1 else "", str(r[2]) if len(r) > 2 else ""
        else:
            continue
        parts = [p.strip() for p in str(raw).split(" - ")]
        il, ilce, name = (parts[0], parts[1], " - ".join(parts[2:])) if len(parts) >= 3 else ("", "", str(raw).strip())
        kind = kind_of(name)
        if not name or kind is None:
            continue  # only ilkokul / ortaokul / lise are offered
        host = str(host).strip().lower()
        out.append({"code": str(path), "name": name, "il": il, "ilce": ilce, "kind": kind,
                    "website": f"https://{host}.meb.k12.tr/" if host and all(c.isalnum() or c in "-_" for c in host) else None})
    return out, int(total) if isinstance(total, (int, str)) and str(total).isdigit() else None


def fetch_province(il: int) -> list[dict[str, Any]]:
    if not 1 <= il <= 81:
        raise ValueError("province code must be 1–81")
    key = f"meb:{il}"
    cached = db.cache_get(key, CACHE_S)
    if cached is not None:
        return cached
    rows: list[dict[str, Any]] = []
    for page in range(MAX_PAGES):
        payload = json.loads(http.fetch(URL, data=_form(il, page * PAGE)).decode("utf-8-sig"))
        got, total = parse_rows(payload)
        rows.extend(got)
        n_raw = len(payload.get("data", [])) if isinstance(payload, dict) else 0
        if n_raw < PAGE or (total is not None and (page + 1) * PAGE >= total):
            break
    db.cache_put(key, rows)
    return rows


def search(il: int, q: str = "", limit: int = 50) -> list[dict[str, Any]]:
    words = tr_lower(q).split()
    rows = fetch_province(il)
    hits = [r for r in rows if all(w in tr_lower(f"{r['name']} {r['ilce']}") for w in words)]
    return hits[:limit]
