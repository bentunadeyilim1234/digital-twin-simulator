# Faz 3 — Okul Verisi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pick a real school from the MEB list, collect what is legally and publicly available about it (MEB list, school website, Open-Meteo weather and air quality), show how complete the data are, let the user fill gaps by hand or from an uploaded aggregate document (processed in memory, then discarded), and simulate on that school in simple mode.

**Architecture:** New workspace-scoped tables `schools` and `school_values`, plus a shared `meb_cache` (public list, not workspace data), in `api/db.py` for SQLite and Postgres. A new package `api/collect/` holds one small module per source (`http.py`, `meb.py`, `weather.py`, `website.py`) plus `ai.py` (OpenAI-compatible gateway) and `documents.py` (CSV/XLSX/PDF → aggregate proposals). Endpoints live in `api/schools.py` (an `APIRouter` included by `main.py`). The frontend adds a school picker and a data panel to the simple screen and a `/kvkk` page.

**Tech Stack:** FastAPI, urllib (stdlib HTTP), pypdf, openpyxl (via pandas), Next.js.

**Spec:** `docs/superpowers/specs/2026-12-16-simple-mode-and-school-data-design.md` (§5.3)

## Global Constraints

- New dependencies only `pypdf` and `openpyxl` (pure Python); requirements.txt and pyproject.toml stay identical.
- Every outbound request: identifying non-personal User-Agent, timeout ≤ 10 s, robots.txt respected for school websites, at most 3 pages per school site, public pages only.
- Uploaded documents: read in memory only; never written to disk, logs or the database. Only user-confirmed aggregate numbers are stored (`source = "belge"`).
- The privacy guard (`twin_engine.datasets.forbidden_columns`) rejects tables with identifying/sensitive columns before anything else happens.
- AI receives only: (a) public school web page text, (b) the uploaded document's text after the privacy guard, (c) numeric simulation summaries. Never workspace data. AI features are hidden when `AI_BASE_URL`/`AI_API_KEY`/`AI_MODEL` are not set; the app works fully without AI.
- Tests never touch the network: sources are tested with recorded fixtures and a monkeypatched fetch.
- The MEB request format (`okullar_ajax.php`, DataTables paging) is from public documentation of the page; it must be verified live in the network-enabled environment. The parser is tolerant (array or object rows).
- Only ilkokul / ortaokul / lise are offered.

## Review Focus

1. A school website that disallows crawling in robots.txt → no page fetched, step reported as skipped.
2. One source failing (timeout, 500, bad JSON) → the others still run; the profile records which failed.
3. An uploaded CSV with a `name`/`tc_kimlik` column → rejected before parsing values or calling AI; nothing stored.
4. AI returns malformed JSON or values outside 0–1 / unknown variables → rejected, user sees "no proposals".
5. Workspace A cannot read or change workspace B's schools (ids are checked with the workspace).
6. Export/import project round-trips schools and values.

---

### Task 1: Storage for schools, values and the MEB cache
**Files:** `backend/api/db.py`; test `backend/tests/test_schools_db.py`
- [ ] Tables + functions: `save_school`, `get_school`, `list_schools`, `delete_school`, `set_school_value`, `list_school_values`, `cache_get(key, max_age_s)`, `cache_put(key, payload)`; `reset_workspace` also clears schools. Tests on SQLite (and Postgres when `TEST_DATABASE_URL`).

### Task 2: Collectors (MEB list, weather, website) with fixtures
**Files:** `backend/api/collect/{__init__,http,meb,weather,website}.py`; test `backend/tests/test_collect.py`
- [ ] `meb.fetch_province(il_code)` → rows `{code, name, il, ilce, kind, website}`; `meb.search(il_code, q)` filters and keeps ilkokul/ortaokul/lise; 30-day cache.
- [ ] `weather.collect(lat, lon)` → current temperature, humidity, precipitation, cloud cover, PM2.5, PM10, plus `e_proxy` (documented rule, low confidence); `weather.geocode(name)`.
- [ ] `website.collect(url)` → robots check, home + `tema/iletisim.php`, extract coordinates (map link), student/teacher/classroom counts (regex), page text for optional AI.

### Task 3: School endpoints and collection run
**Files:** `backend/api/schools.py`, `backend/api/main.py`; test `backend/tests/test_schools_api.py`
- [ ] `GET /api/schools/catalog?il=&q=`, `POST /api/schools`, `GET /api/schools`, `GET /api/schools/{id}` (values + completeness), `DELETE /api/schools/{id}`, `POST /api/schools/{id}/collect` (step log), `PUT /api/schools/{id}/values/{var}` (manual, raw → 0–1 via normalization), `GET /api/schools/{id}/scenario` (initial state from values, defaults marked).
- [ ] Completeness: real (auto/document/manual) vs estimated vs default out of 16; confidence label thresholds: ≥10 real → high, ≥5 → medium, else low.
- [ ] Export/import project includes schools.

### Task 4: AI gateway and document upload
**Files:** `backend/api/collect/ai.py`, `backend/api/collect/documents.py`, endpoints in `api/schools.py`; test `backend/tests/test_documents.py`
- [ ] `ai.configured()`, `ai.chat_json(system, user, schema_check)`; `GET /api/ai/status`; `POST /api/ai/explain` (numeric summary only).
- [ ] `POST /api/schools/{id}/documents` (multipart, consent required, ≤10 MB, csv/xlsx/pdf): privacy guard → table columns mapped to variables (mean of last period, raw→0–1 normalization) and/or AI extraction → proposals with evidence; nothing stored. `POST /api/schools/{id}/documents/confirm` stores accepted ones as `belge`.

### Task 5: Frontend — picker, data panel, AI explain, KVKK
**Files:** `frontend/components/simple/SchoolPicker.tsx`, `DataPanel.tsx`, `SimplePage.tsx`, `Panels.tsx`, `lib/types.ts`, i18n, `frontend/app/kvkk/page.tsx`, `AppShell.tsx`
- [ ] Header: school picker (il select + name search → create + collect with step progress), completeness badge opening the data panel (rows: value, source badge, date, edit; document upload with consent checkbox and confirmation list).
- [ ] Simple page uses the active school's scenario (initial state) and weather (season sky + haze from PM2.5, environment card values, precipitation), classrooms/floors for the 3D model.
- [ ] "Açıkla (AI)" button in recommendations when AI is configured.
- [ ] `/kvkk` page TR/EN (draft, placeholder data controller).

### Task 6: End-to-end and docs
- [ ] e2e: with the backend's collectors stubbed by env `TWIN_COLLECT_FIXTURES=1`, pick a school, see completeness, enter a manual value, see the score change; `/kvkk` renders.
- [ ] README / ARCHITECTURE / LIMITATIONS: sources, rules, AI env vars, document handling.
- [ ] Full checks, commit, push, final review.
