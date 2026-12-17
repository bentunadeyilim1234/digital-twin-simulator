"""Open-Meteo (free, no key): geocoding, current weather + last 92 days, current air quality.

Outdoor weather does not measure indoor comfort. It only gives a LOW-confidence estimate for the
model's environmental comfort E, by this documented rule:
    share  = fraction of the past 92 days with Tmax ≥ 32 °C, Tmin ≤ −5 °C or precipitation ≥ 20 mm
    pm_pen = min(0.15, max(0, PM2.5 − 15) / 100)
    E      = clip(0.85 − 0.5·share − pm_pen, 0.30, 0.90)
"""

from __future__ import annotations

import json
import urllib.parse
from typing import Any, Optional

from . import http

SNOW = {71, 73, 75, 77, 85, 86}
RAIN = {51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99}


def _get(url: str) -> dict[str, Any]:
    return json.loads(http.fetch(url).decode("utf-8"))


def geocode(name: str) -> Optional[dict[str, float]]:
    q = urllib.parse.urlencode({"name": name, "count": 1, "language": "tr", "countryCode": "TR"})
    res = _get(f"https://geocoding-api.open-meteo.com/v1/search?{q}").get("results") or []
    return {"lat": float(res[0]["latitude"]), "lon": float(res[0]["longitude"])} if res else None


def e_proxy(tmax: list, tmin: list, rain: list, pm25: Optional[float]) -> Optional[float]:
    days = [(a, b, c) for a, b, c in zip(tmax, tmin, rain) if a is not None and b is not None]
    if not days:
        return None
    bad = sum(1 for a, b, c in days if a >= 32 or b <= -5 or (c or 0) >= 20)
    pen = min(0.15, max(0.0, (pm25 or 0) - 15) / 100)
    return round(min(0.9, max(0.3, 0.85 - 0.5 * bad / len(days) - pen)), 3)


def collect(lat: float, lon: float) -> dict[str, Any]:
    loc = f"latitude={lat:.4f}&longitude={lon:.4f}"
    f = _get(f"https://api.open-meteo.com/v1/forecast?{loc}&current=temperature_2m,relative_humidity_2m,precipitation,cloud_cover,weather_code"
             "&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&past_days=92&forecast_days=1&timezone=auto")
    cur = f.get("current") or {}
    try:
        air = (_get(f"https://air-quality-api.open-meteo.com/v1/air-quality?{loc}&current=pm2_5,pm10").get("current") or {})
    except http.FetchError:
        air = {}
    d = f.get("daily") or {}
    code = cur.get("weather_code")
    return {
        "temperature": cur.get("temperature_2m"), "humidity": cur.get("relative_humidity_2m"),
        "precipitation": cur.get("precipitation"), "cloud_cover": cur.get("cloud_cover"),
        "precip_kind": "snow" if code in SNOW else "rain" if code in RAIN else None,
        "pm2_5": air.get("pm2_5"), "pm10": air.get("pm10"), "time": cur.get("time"),
        "e_proxy": e_proxy(d.get("temperature_2m_max") or [], d.get("temperature_2m_min") or [], d.get("precipitation_sum") or [], air.get("pm2_5")),
    }
