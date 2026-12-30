# Architecture

```text
 Browser (Next.js client components, TR/EN)        Next.js server (Vercel / node)
 ┌──────────────────────────────────────────┐       ┌─────────────────────────────┐
 │ Overview · 3D Twin · Variables · Causal  │  /api │ rewrites /api/* → BACKEND_URL│
 │ Lab · Scenarios · Analytics · Data · Docs │──────▶│ (same-origin, no CORS)       │
 │ zustand store · Recharts · R3F (lazy)    │       └──────────────┬──────────────┘
 └──────────────────────────────────────────┘                      │ HTTP/JSON
                                                                    ▼
                         FastAPI (backend/api) — thin layer, workspace-scoped
                         ┌───────────────────────────────────────────────────┐
                         │ main.py: model · edges · parameters · scenarios ·  │
                         │ simulate/compare · analytics · datasets · exports  │
                         │ db.py: SQLite (workspaces, scenarios, datasets,    │
                         │        runs)                                       │
                         └──────────────────────┬────────────────────────────┘
                                                │ Python calls
                         twin_engine (backend/twin_engine) — single source of maths
                         ┌───────────────────────────────────────────────────┐
                         │ schemas · config · normalization · params         │
                         │ model (matrix compilation, stability)             │
                         │ scenarios (resolution, schedules, comparability)   │
                         │ simulator (step(), run(), full-map Jacobian)       │
                         │ indices · anchoring · equations · graph            │
                         │ synthetic · datasets · uncertainty · sensitivity   │
                         │ calibration · validation                           │
                         └──────────────────────┬────────────────────────────┘
                                                │ reads
                         backend/config/model_config.json · scenario_templates.json · references.json
```

## Principles

1. **One authoritative configuration.** Variables, relationships, parameters, loops and
   templates live in `backend/config/`. The simulator, causal graph, variables page, parameter
   registry, equations and generated documentation all read it.
2. **One implementation of the mathematics.** `twin_engine` has no web dependencies. The
   frontend performs no model calculations: it formats numbers, maps values to colours, and
   computes the plain display mean used to tint 3D zones. Normalisation and raw-unit
   conversion are done by the engine (`/api/normalize`, `/api/denormalize`).
3. **Single transition function.** `simulator.step()` is the only implementation of the
   monthly update; `run()` iterates it and the stability analysis differentiates it.
4. **Fast re-parameterisation.** `compile_model()` maps every parameter id to one matrix
   cell (`param_slots`), so analysis layers patch compiled copies instead of re-validating
   the configuration (≈1 ms per 36-month run).
5. **Outer layers are separate.** Randomness exists only in synthetic data, LHS sampling,
   Morris/Sobol sampling and MCMC — always seeded.

## Persistence

Postgres when `DATABASE_URL` is set (hosted; one connection per process, probed and re-opened
after idle drops), otherwise SQLite (`TWIN_DB_PATH`, default `backend/data/twin.sqlite3`). The SQL
is a subset valid in both. One row per workspace holding
its model configuration, plus scenarios, datasets and saved runs (last 150 per workspace).
The browser keeps a random workspace id in `localStorage`; new workspaces are seeded
atomically with S0–S4 and a synthetic dataset; seeded ids are deterministic (`s0_<ws>`,
`ds_seed_<ws>`) and seeding is idempotent, so parallel hosting instances agree.

## School data (`backend/api/schools.py`, `backend/api/collect/`)

- Tables `schools` and `school_values` are scoped to the workspace; `meb_cache` (public MEB list per province, 30 days) is shared.
- One small module per source: `meb.py` (POST `okullar_ajax.php`, DataTables paging, tolerant row parser — verify the request
  fields live), `website.py` (robots.txt, at most 2 pages of `*.meb.k12.tr`, counts and map coordinates), `weather.py`
  (Open-Meteo forecast with 92 past days, air quality, geocoding; low-confidence comfort estimate for E), `http.py`
  (User-Agent, 10 s timeout, 3 MB cap, fixture mode). A failing source is reported and the others continue.
- Only `https://<okul>.meb.k12.tr` addresses are crawled, which also keeps the collector from reaching arbitrary hosts.
- Documents (`documents.py`): CSV/XLSX/text PDF ≤ 10 MB read in memory; privacy guard on table columns; identifiers masked
  before any AI call; the response holds proposals only; `…/documents/confirm` stores the values the user accepts.
- `ai.py`: one OpenAI-compatible `/chat/completions` call via `urllib`; JSON replies are parsed and validated, invalid ones rejected.

## Frontend

- Next.js 16 App Router, TypeScript, Tailwind 4, Radix primitives styled shadcn-style.
- `lib/i18n` — centralised dictionaries; Turkish default; parity enforced by a unit test.
- `lib/store.ts` — zustand: config, scenarios, datasets, active scenario, last comparison.
- Simple mode: `components/simple/*`, pure helpers in `lib/simple.ts` (controls ↔ scenario, score, season, colours),
  `lib/useSimulation.ts` (debounced simulate + no-action reference + recommendations, stale responses dropped),
  `lib/school.ts` (active school per browser in localStorage).
- Charts: Recharts (single y-axis, crosshair tooltips, P5–P95 range bands, table view toggle);
  validated dark categorical palette; scenario colours follow the entity, not rank.
- Score breakdown (`components/simple/Score.tsx`): `scoreWeights` reads the engine's weights and `scoreChanges` splits a score
  difference by indicator exactly (the score is a weighted mean). Level bands (`BANDS`: fair 55, good 70) also set the 3D colours.
- 3D model (`components/world/*`), shared by simple mode and the 3D twin page: procedural geometry and textures, no downloaded
  assets; instanced drawing; ambient occlusion is added when the view rests ("high quality", off by default on phones and software rendering).
- 3D: React Three Fiber + drei, `frameloop="demand"` (renders only on change), lazy-loaded via
  `next/dynamic`; 2D SVG fallback when WebGL is unavailable.

## Testing

| Layer | Tool | Location |
|---|---|---|
| Engine & analytics | pytest (76) | `backend/tests/test_engine.py`, `test_analytics.py` |
| API & persistence | pytest + TestClient (15) | `backend/tests/test_api.py` |
| Frontend units | vitest + Testing Library (15) | `frontend/tests` |
| End-to-end | Playwright (5 specs, real stack) | `frontend/e2e` |

## Deployment

- **Frontend**: Vercel (root directory `frontend`, env `BACKEND_URL`), or `frontend/Dockerfile`.
- **Engine**: any container host (`backend/Dockerfile`; `render.yaml` blueprint with a
  persistent disk for SQLite), env `TWIN_ALLOWED_ORIGINS`, `TWIN_DB_PATH`, `DATABASE_URL`.
- **Local**: `scripts/dev.sh`, or `docker compose up --build`.
