"""Turn an uploaded aggregate document into PROPOSED indicator values. Nothing here is stored.

The file is read from memory only. Tables pass the privacy guard first; columns named after a model
indicator give their latest value. Free text (PDF, or tables without such columns) goes to the AI
gateway, after masking identifiers, with a request for aggregate numbers only.
"""

from __future__ import annotations

import io
import re
from typing import Any, Optional

import pandas as pd

from twin_engine.datasets import DatasetError, forbidden_columns, parse_upload, suggest_mapping
from twin_engine.normalization import normalize, spec_for_variable
from twin_engine.schemas import ALL_VARS

from . import ai

MAX_BYTES = 10 * 1024 * 1024
MAX_TEXT = 20_000
_MASKS = [
    (re.compile(r"\b[1-9]\d{10}\b"), "[kimlik]"),  # TC kimlik no
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"), "[e-posta]"),
    (re.compile(r"(?:\+?90[\s-]?)?\(?0?5\d{2}\)?[\s-]?\d{3}[\s-]?\d{2}[\s-]?\d{2}"), "[telefon]"),
]


class DocumentError(ValueError):
    pass


def mask(text: str) -> str:
    for pat, rep in _MASKS:
        text = pat.sub(rep, text)
    return text


def read(content: bytes, filename: str) -> dict[str, Any]:
    if len(content) > MAX_BYTES:
        raise DocumentError("file is larger than 10 MB")
    name = filename.lower()
    try:
        if name.endswith(".csv"):
            return {"table": parse_upload(content, name)}
        if name.endswith(".xlsx"):
            return {"table": pd.read_excel(io.BytesIO(content), dtype=str, engine="openpyxl")}
        if name.endswith(".pdf"):
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(content))
            text = " ".join((p.extract_text() or "") for p in reader.pages[:40])
            text = re.sub(r"\s+", " ", text).strip()
            if not text:
                raise DocumentError("the PDF has no text layer (scanned images are not read)")
            return {"text": text[:MAX_TEXT]}
    except (DocumentError, DatasetError):
        raise
    except Exception as e:  # corrupt files of any kind
        raise DocumentError(f"could not read the file ({type(e).__name__})") from e
    raise DocumentError("unsupported file type; upload .csv, .xlsx or a text .pdf")


def _to_unit(var: dict[str, Any], value: float, unit: Optional[str]) -> Optional[float]:
    """Value → model 0–1 scale.
    - a percentage for an indicator not measured in % (e.g. "% agree" for a Likert item) → share 0–1;
    - otherwise a 0–1 value without a % unit is taken as already normalised;
    - otherwise a value inside the indicator's measurement range is normalised with it.
    shortcut: a raw 0–1 value on a wider scale (e.g. Likert 1) is read as normalised; the user confirms each value."""
    m = var["measurement"]
    pct = bool(unit and "%" in unit)
    if pct and m["upper"] != 100:
        return round(value / 100, 4) if 0 <= value <= 100 else None
    if not pct and 0 <= value <= 1:
        return round(value, 4)
    if m["lower"] <= value <= m["upper"]:
        return round(float(normalize(value, spec_for_variable(var))), 4)
    return None


def table_proposals(cfg: dict[str, Any], df: pd.DataFrame) -> list[dict[str, Any]]:
    cols = [str(c) for c in df.columns]
    bad = forbidden_columns(cols)
    if bad:
        raise DocumentError(f"columns rejected by the privacy guard: {bad}")
    meta = {v["symbol"]: v for v in cfg["variables"]}
    out = []
    for col, sym in suggest_mapping(cfg, cols).items():
        if sym not in ALL_VARS:
            continue
        vals = pd.to_numeric(df[col].astype(str).str.replace(",", ".", regex=False), errors="coerce").dropna()
        if vals.empty:
            continue
        z = _to_unit(meta[sym], float(vals.iloc[-1]), None)
        if z is not None:
            out.append({"variable": sym, "value": z, "raw": float(vals.iloc[-1]), "evidence": f"column '{col}', last row"})
    return out


def table_text(df: pd.DataFrame) -> str:
    return df.head(60).to_csv(index=False)[:MAX_TEXT]


SYSTEM = ("You read institutional school documents (aggregate surveys, inspection reports). Return ONLY JSON "
          '{"items":[{"variable":"<symbol>","value":<number>,"unit":"<unit or %>","evidence":"<short quote>"}]}. '
          "Use only aggregate figures that clearly measure one listed indicator. Never return names or any data about a person. "
          'If nothing fits, return {"items":[]}.')


def ai_proposals(cfg: dict[str, Any], text: str) -> list[dict[str, Any]]:
    meta = {v["symbol"]: v for v in cfg["variables"]}
    listing = "\n".join(f"{s}: {v['labels']['en']} ({v['measurement']['unit']}, {v['measurement']['lower']}–{v['measurement']['upper']})"
                        for s, v in meta.items())
    reply = ai.parse_json(ai.chat(SYSTEM, f"Indicators:\n{listing}\n\nDocument:\n{mask(text)[:MAX_TEXT]}"))
    items = reply.get("items") if isinstance(reply, dict) else None
    if not isinstance(items, list):
        raise ai.AIError("AI reply did not match the expected shape")
    out = []
    for it in items[:16]:
        if not isinstance(it, dict) or it.get("variable") not in meta or not isinstance(it.get("value"), (int, float)):
            continue
        z = _to_unit(meta[it["variable"]], float(it["value"]), str(it.get("unit") or ""))
        if z is not None:
            out.append({"variable": it["variable"], "value": z, "raw": float(it["value"]),
                        "evidence": mask(str(it.get("evidence") or ""))[:300]})
    return out
