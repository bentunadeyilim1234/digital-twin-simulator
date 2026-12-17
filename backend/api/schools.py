"""School profiles: MEB picker, public-data collection, completeness, manual entry, documents, AI.

All school data are scoped to the caller's workspace (X-Workspace-Id). Uploaded documents are read
in memory and discarded when the request ends; only values the user confirms are stored.
"""

from __future__ import annotations

import copy
import re
import urllib.parse
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from api import db
from api.collect import ai, documents, http, meb, weather, website
from api.main import _cfg, workspace
from twin_engine.normalization import normalize, spec_for_variable
from twin_engine.schemas import ALL_VARS

router = APIRouter(prefix="/api")

REAL = ("otomatik", "belge", "elle")
CONFIDENCE = {"elle": "orta", "belge": "yüksek"}


def _school_or_404(ws: str, sid: str) -> dict[str, Any]:
    s = db.get_school(ws, sid)
    if s is None:
        raise HTTPException(404, "school not found")
    return s


def _is_real(v: dict[str, Any]) -> bool:
    return str(v.get("source", "")).split(":")[0] in REAL


def completeness(values: dict[str, dict[str, Any]]) -> dict[str, Any]:
    real = sum(1 for s in ALL_VARS if s in values and _is_real(values[s]))
    est = sum(1 for s in ALL_VARS if s in values and not _is_real(values[s]))
    level = "yüksek" if real >= 10 else "orta" if real >= 5 else "düşük"
    return {"total": len(ALL_VARS), "real": real, "estimated": est, "default": len(ALL_VARS) - real - est, "confidence": level,
            "rule": "yüksek: ≥10 gerçek kaynak, orta: ≥5, düşük: <5 (gerçek = otomatik, belge veya elle)"}


def _full(ws: str, s: dict[str, Any]) -> dict[str, Any]:
    vals = db.list_school_values(ws, s["id"])
    return {**s, "values": vals, "completeness": completeness(vals)}


# ----------------------------------------------------------------------------- picker
@router.get("/schools/catalog")
def catalog(il: int, q: str = "", ws: str = Depends(workspace)) -> dict[str, Any]:
    try:
        return {"il": il, "items": meb.search(il, q)}
    except http.FetchError as e:
        raise HTTPException(502, f"MEB okul listesine ulaşılamadı ({e})") from e


class SchoolIn(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    code: str = Field(default="", max_length=40)
    il: str = Field(default="", max_length=60)
    ilce: str = Field(default="", max_length=60)
    kind: Optional[str] = Field(default=None, max_length=20)
    website: Optional[str] = Field(default=None, max_length=200)


def _check_site(url: Optional[str]) -> Optional[str]:
    """Only official school sites are crawled (also keeps the collector from reaching arbitrary hosts)."""
    if not url:
        return None
    p = urllib.parse.urlsplit(url)
    if p.scheme != "https" or not re.fullmatch(r"[a-z0-9-]+\.meb\.k12\.tr", p.hostname or ""):
        raise HTTPException(422, "website must be an https://<okul>.meb.k12.tr address")
    return f"https://{p.hostname}/"


@router.post("/schools")
def create_school(body: SchoolIn, ws: str = Depends(workspace)) -> dict[str, Any]:
    data = body.model_dump()
    data["website"] = _check_site(body.website)
    existing = next((s for s in db.list_schools(ws) if body.code and s.get("code") == body.code), None)
    return _full(ws, existing or db.save_school(ws, data))


@router.get("/schools")
def list_schools(ws: str = Depends(workspace)) -> list[dict[str, Any]]:
    return [_full(ws, s) for s in db.list_schools(ws)]


@router.get("/schools/{sid}")
def get_school(sid: str, ws: str = Depends(workspace)) -> dict[str, Any]:
    return _full(ws, _school_or_404(ws, sid))


@router.delete("/schools/{sid}")
def delete_school(sid: str, ws: str = Depends(workspace)) -> dict[str, Any]:
    if not db.delete_school(ws, sid):
        raise HTTPException(404, "school not found")
    return {"deleted": sid}


# ----------------------------------------------------------------------------- collection
@router.post("/schools/{sid}/collect")
def collect(sid: str, ws: str = Depends(workspace)) -> dict[str, Any]:
    """Run each public source in turn; a failing source is reported and the others continue."""
    s = _school_or_404(ws, sid)
    steps: list[dict[str, Any]] = []

    def step(name: str, status: str, detail: str = "") -> None:
        steps.append({"step": name, "status": status, "detail": detail})

    if s.get("website"):
        try:
            w = website.collect(s["website"])
            if w["pages"]:
                for k in ("students", "teachers", "classrooms"):
                    if w.get(k):
                        s[k] = w[k]
                if w.get("lat"):
                    s["lat"], s["lon"], s["location_source"] = w["lat"], w["lon"], "okul sitesi haritası"
                found = [k for k in ("students", "teachers", "classrooms", "lat") if w.get(k)]
                step("website", "ok", ", ".join(found) or "sayfa okundu, sayısal bilgi bulunamadı")
            else:
                step("website", "skipped", w.get("skipped") or "sayfa okunamadı")
        except (http.FetchError, ValueError) as e:
            step("website", "failed", str(e))
    else:
        step("website", "skipped", "web adresi yok")

    if not s.get("lat"):
        try:
            place = s.get("ilce") or s.get("il")
            g = weather.geocode(meb.tr_lower(place)) if place else None
            if g:
                s.update(g, location_source="ilçe merkezi (yaklaşık)")
                step("location", "ok", "ilçe merkezi kullanıldı (düşük güvenilirlik)")
            else:
                step("location", "skipped", "konum bulunamadı")
        except (http.FetchError, ValueError, KeyError) as e:
            step("location", "failed", str(e))

    if s.get("lat"):
        try:
            w = weather.collect(float(s["lat"]), float(s["lon"]))
            s["weather"] = w
            vals = db.list_school_values(ws, sid)
            if w.get("e_proxy") is not None and not ("E" in vals and _is_real(vals["E"])):
                db.set_school_value(ws, sid, "E", {"value": w["e_proxy"], "source": "tahmini:dış hava", "confidence": "düşük",
                                                   "note": "Son 92 günün dış hava ve PM2.5 değerinden belgelenmiş kuralla tahmin"})
            step("weather", "ok", f"{w.get('temperature')} °C, PM2.5 {w.get('pm2_5')}")
        except (http.FetchError, ValueError, KeyError) as e:
            step("weather", "failed", str(e))
    else:
        step("weather", "skipped", "konum yok")

    s["collected_at"] = db.now()
    s["collect_steps"] = steps
    return _full(ws, db.save_school(ws, s))


# ----------------------------------------------------------------------------- values
class ValueIn(BaseModel):
    value: Optional[float] = Field(default=None, ge=0, le=1)
    raw: Optional[float] = None
    note: str = Field(default="", max_length=300)


@router.put("/schools/{sid}/values/{var}")
def set_value(sid: str, var: str, body: ValueIn, ws: str = Depends(workspace)) -> dict[str, Any]:
    _school_or_404(ws, sid)
    meta = next((v for v in _cfg(ws)["variables"] if v["symbol"] == var), None)
    if meta is None:
        raise HTTPException(404, "unknown variable")
    if body.value is None and body.raw is None:
        raise HTTPException(422, "give value (0–1) or raw")
    rec: dict[str, Any] = {"source": "elle", "confidence": CONFIDENCE["elle"], "note": body.note}
    if body.raw is not None:
        m = meta["measurement"]
        if not m["lower"] <= body.raw <= m["upper"]:
            raise HTTPException(422, f"raw value must be within {m['lower']}–{m['upper']} {m['unit']}")
        rec.update(value=round(float(normalize(body.raw, spec_for_variable(meta))), 4), raw=body.raw, unit=m["unit"])
    else:
        rec["value"] = body.value
    db.set_school_value(ws, sid, var, rec)
    return get_school(sid, ws)


@router.delete("/schools/{sid}/values/{var}")
def delete_value(sid: str, var: str, ws: str = Depends(workspace)) -> dict[str, Any]:
    _school_or_404(ws, sid)
    db.delete_school_value(ws, sid, var)
    return get_school(sid, ws)


@router.get("/schools/{sid}/scenario")
def school_scenario(sid: str, ws: str = Depends(workspace)) -> dict[str, Any]:
    """The workspace baseline with this school's values as its starting state."""
    s = _school_or_404(ws, sid)
    base = next((x for x in db.list_scenarios(ws) if x.get("is_baseline")), None)
    if base is None:
        raise HTTPException(404, "no baseline scenario")
    sc = copy.deepcopy(base)
    vals = db.list_school_values(ws, sid)
    for sym, v in vals.items():
        if sym in sc["initial_state"] and isinstance(v.get("value"), (int, float)):
            sc["initial_state"][sym] = float(v["value"])
    sc.update(id=f"school_{sid}", name=s["name"], labels=None, template_id=None, is_baseline=False)
    return {"scenario": sc, "sources": {sym: (vals[sym]["source"] if sym in vals else "varsayılan") for sym in ALL_VARS}}


# ----------------------------------------------------------------------------- documents (in memory only)
@router.post("/schools/{sid}/documents")
def upload_document(sid: str, file: UploadFile = File(...), consent: str = Form(""), ws: str = Depends(workspace)) -> dict[str, Any]:
    # sync on purpose: parsing and the AI call run in the thread pool instead of blocking the event loop
    _school_or_404(ws, sid)
    if consent != "true":
        raise HTTPException(422, "confirm that the document holds only aggregate data and that you may upload it")
    content = file.file.read(documents.MAX_BYTES + 1)
    try:
        doc = documents.read(content, file.filename or "")
        del content
        cfg = _cfg(ws)
        proposals: list[dict[str, Any]] = []
        notes: list[str] = []
        text = doc.get("text")
        if "table" in doc:
            proposals = documents.table_proposals(cfg, doc["table"])
            if not proposals:
                text = documents.table_text(doc["table"])
        if not proposals and text:
            if ai.configured():
                try:
                    proposals = documents.ai_proposals(cfg, text)
                except ai.AIError as e:
                    notes.append(str(e))
            else:
                notes.append("AI is not configured: only tables with indicator columns can be read")
        return {"proposals": proposals, "ai_used": bool(text) and ai.configured(), "notes": notes, "stored": False}
    finally:
        doc = None  # noqa: F841 (drop the parsed document before the response is sent)


class ConfirmItem(BaseModel):
    variable: str
    value: float = Field(ge=0, le=1)
    raw: Optional[float] = None
    evidence: str = Field(default="", max_length=300)


class ConfirmBody(BaseModel):
    items: list[ConfirmItem] = Field(max_length=16)


@router.post("/schools/{sid}/documents/confirm")
def confirm_document(sid: str, body: ConfirmBody, ws: str = Depends(workspace)) -> dict[str, Any]:
    _school_or_404(ws, sid)
    for it in body.items:
        if it.variable not in ALL_VARS:
            raise HTTPException(422, f"unknown variable {it.variable}")
    for it in body.items:
        db.set_school_value(ws, sid, it.variable, {"value": it.value, "raw": it.raw, "source": "belge",
                                                   "confidence": CONFIDENCE["belge"], "note": it.evidence})
    return get_school(sid, ws)


# ----------------------------------------------------------------------------- AI
@router.get("/ai/status")
def ai_status() -> dict[str, Any]:
    return {"configured": ai.configured()}


class ExplainBody(BaseModel):
    summary: dict[str, float | int | str | None] = Field(max_length=60)
    lang: str = Field(default="tr", pattern="^(tr|en)$")


@router.post("/ai/explain")
def ai_explain(body: ExplainBody) -> dict[str, Any]:
    """Plain-language explanation of a NUMERIC simulation summary (no school data, no documents)."""
    if not ai.configured():
        raise HTTPException(404, "AI is not configured")
    for k, v in body.summary.items():
        if len(k) > 60 or (isinstance(v, str) and len(v) > 120):
            raise HTTPException(422, "summary must be short numeric fields")
    language = "Turkish" if body.lang == "tr" else "English"
    system = (f"You explain results of an institutional school-readiness simulation to teachers in {language}, in at most 6 short sentences. "
              "Talk about the institution only; never about individuals, violence or risk of harm. Values are illustrative model outputs.")
    try:
        return {"text": ai.chat(system, "Summary: " + ", ".join(f"{k}={v}" for k, v in body.summary.items()), max_tokens=400).strip()}
    except ai.AIError as e:
        raise HTTPException(502, str(e)) from e
