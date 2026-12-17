# Faz 1 — Motor ve Kayıt Sağlamlaştırma Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** End the instance-dependent "not found" errors on Vercel, give the backend durable storage, make the default Bayesian calibration converge, and guarantee no endpoint returns 500 or NaN.

**Architecture:** Seeded IDs become deterministic and seeding becomes idempotent. `api/db.py` keeps its public functions but talks to Postgres (pg8000) when `DATABASE_URL` is set, otherwise SQLite. The JSON response layer maps non-finite floats to `null`. The Bayes sampler is fixed at its root cause against measurable acceptance criteria.

**Tech Stack:** Python 3.12+, FastAPI, SQLite / Postgres via `pg8000`, numpy/scipy, pytest.

**Spec:** `docs/superpowers/specs/2026-12-16-simple-mode-and-school-data-design.md` (§5.1)

## Global Constraints

- New Python dependencies: only `pg8000` in this phase. Pure Python; keep `backend/requirements.txt` and `backend/pyproject.toml` identical (`test_deps_in_sync`).
- Public signatures of every `db.*` function stay unchanged; callers in `api/main.py` must not change for storage reasons.
- No local `DATABASE_URL` → SQLite at the current path (behaviour unchanged for dev, Docker, tests).
- Bayes acceptance: default settings converge (all split-R̂ ≤ 1.1) on synthetic datasets with seeds 42–46; one call ≤ 8 s locally; each `truth` value lies inside its posterior q05–q95.
- No endpoint returns HTTP 500 for any input; no response body contains `NaN`/`Infinity`.
- Output framing unchanged: institutional indicators, never probabilities of harm.

## Review Focus

1. Two workspaces whose ids share the first 8 characters → seeded ids must not collide (test in Task 1).
2. Two Vercel instances seeding the same workspace at the same time against one shared database → second seed must be a no-op, not a primary-key error (test in Task 1).
3. Neon closes an idle connection → the next request must reconnect transparently (test in Task 2).
4. A computation yields NaN/inf somewhere deep (e.g. R² on a constant series) → response still renders with `null` (test in Task 3).
5. A user-imported short or noisy dataset in Bayes → a "not converged" result, never an exception or timeout beyond the limit (test in Task 4).

---

### Task 1: Deterministic, idempotent seeding

**Files:**
- Modify: `backend/api/main.py` (`_seed_unlocked`)
- Modify: `backend/api/db.py` (`upsert_scenario`, `save_dataset`, ordering clauses)
- Test: `backend/tests/test_storage.py` (new)

**Interfaces:**
- Produces: seeded scenario id `f"{template_id.lower()}_{ws}"` (e.g. `s0_myws`), seeded dataset id `f"ds_seed_{ws}"`. Later tasks and Phase 2 may rely on these.
- Produces: `db.upsert_scenario` and `db.save_dataset` are single-statement upserts (`INSERT ... ON CONFLICT(id) DO UPDATE ...`), valid in both SQLite and Postgres.

- [ ] **Step 1: Write the failing tests** in `backend/tests/test_storage.py` using the existing `tmp_db` fixture and `fastapi.testclient.TestClient(app)`:
  - `test_seed_ids_are_deterministic_across_fresh_databases`: seed ws `"abc"` in DB 1, list scenario ids and dataset ids; point `TWIN_DB_PATH` at a second fresh file, seed again; assert both id lists are equal and `"s0_abc"` and `"ds_seed_abc"` are present.
  - `test_seed_ids_do_not_collide_for_shared_prefix`: seed ws `"abcdefgh1"` and `"abcdefgh2"` in one DB; assert both return 200 on `GET /api/scenarios` with 5 scenarios each and disjoint ids.
  - `test_seed_is_idempotent_when_run_twice`: call `main._seed_unlocked("dup")` twice; assert no exception and exactly 5 scenarios and 1 dataset.
  - `test_scenario_order_is_template_order`: names of the first five listed scenarios start with `S0`…`S4` in order.
- [ ] **Step 2: Run** `cd backend && .venv/bin/python -m pytest tests/test_storage.py -v` — expect FAIL (random ids; second seed raises IntegrityError).
- [ ] **Step 3: Implement.** In `_seed_unlocked`: ids as above (full `ws`, not `ws[:8]`). In `db.py`: `upsert_scenario` and `save_dataset` become `ON CONFLICT(id) DO UPDATE`; `create_workspace` uses `ON CONFLICT DO NOTHING`. Replace every `rowid` in `ORDER BY` with `id` (Postgres has no rowid); replace `LIMIT -1 OFFSET ?` in `save_run` with selecting ids ordered and slicing `[MAX_RUNS_PER_WORKSPACE:]` in Python.
- [ ] **Step 4: Run** the new tests and the full suite: `.venv/bin/python -m pytest -q` — expect all pass (91 existing + 4 new).
- [ ] **Step 5: Commit** `git commit -m "Make workspace seeding deterministic and idempotent"`.

### Task 2: Postgres backend for `api/db.py`

**Files:**
- Modify: `backend/api/db.py`
- Modify: `backend/requirements.txt`, `backend/pyproject.toml` (add `pg8000>=1.31`)
- Modify: `backend/tests/test_storage.py`
- Modify: `README.md` (Hosted deployment: `DATABASE_URL`, remove the "/tmp not durable" caveat when set), `docs/ARCHITECTURE.md` (storage paragraph)

**Interfaces:**
- Consumes: Task 1's SQL (portable subset).
- Produces: `db.backend() -> Literal["sqlite", "postgres"]`; `db.conn()` context manager yielding an object with `execute(sql, params) -> cursor-like` whose `fetchone()/fetchall()` rows support `row["col"]`, and `.rowcount`. SQL is written with `?`; the postgres path rewrites `?` → `%s`.

- [ ] **Step 1: Write the failing tests.** Parametrize a `store` fixture over `["sqlite", "postgres"]`; the postgres param is skipped unless `TEST_DATABASE_URL` is set (it then sets `DATABASE_URL` and drops/creates the tables). Tests, run against each backend:
  - `test_roundtrip_all_tables`: create workspace, `save_config`, `upsert_scenario` twice (update path), `save_dataset`, `save_run` ×3, `list_*`, `get_*`, `delete_*`, `reset_workspace`; assert values round-trip exactly and `rowcount`-based deletes return `True`/`False` correctly.
  - `test_run_retention_cap`: save `MAX_RUNS_PER_WORKSPACE + 5` runs; assert `len(list_runs(ws, limit=200)) == MAX_RUNS_PER_WORKSPACE`.
  - `test_reconnects_after_connection_drop` (postgres only): close the cached connection behind the module's back; assert the next `db.get_workspace(ws)` succeeds.
  - `test_backend_selection`: without `DATABASE_URL` `db.backend() == "sqlite"`; with it `"postgres"`.
- [ ] **Step 2: Run** the tests with SQLite only — expect FAIL on `db.backend` missing. Install a local Postgres for verification (`apt-get install -y postgresql`, start it, create a db) and export `TEST_DATABASE_URL`; expect the postgres-param tests to FAIL.
- [ ] **Step 3: Implement.** When `DATABASE_URL` is set: one module-level `pg8000.dbapi` connection, created lazily under `_LOCK`, reused across calls, recreated on `pg8000.exceptions.InterfaceError`/closed-connection errors (one retry). Schema is created once per process (statements executed one by one), not on every `conn()`. Rows converted to dicts from `cursor.description`. Commit on success, rollback on exception. SQLite path keeps its current behaviour. Parse `DATABASE_URL` with `urllib.parse` (user, password, host, port, database, `sslmode=require` → `ssl_context=True`).
- [ ] **Step 4: Run** `pytest tests/test_storage.py -v` with and without `TEST_DATABASE_URL`; then the full suite once with `DATABASE_URL` pointing at the local Postgres — expect all pass on both backends.
- [ ] **Step 5: Commit** `git commit -m "Postgres storage when DATABASE_URL is set"`.

### Task 3: No 500s, no NaN — response guard and dirty-input sweep

**Files:**
- Modify: `backend/api/main.py` (`app = FastAPI(..., default_response_class=...)`)
- Test: `backend/tests/test_robustness.py` (new)

**Interfaces:**
- Produces: every JSON response is encoded with non-finite floats replaced by `null` (recursively, including numpy scalars).

- [ ] **Step 1: Write the failing tests** in `test_robustness.py` (TestClient with `raise_server_exceptions=False`, fresh `tmp_db`):
  - `test_non_finite_floats_render_as_null`: add a throwaway route in the test returning `{"a": float("nan"), "b": [float("inf"), 1.0]}`; assert 200 and body `{"a": None, "b": [None, 1.0]}`.
  - `test_dirty_inputs_never_500`: table-driven over (method, path, body) cases, each asserting `status < 500` and that `json.loads(text)` succeeds with default `parse_constant` raising on NaN. Cases at minimum:
    - calibration LSQ/Bayes/historical with `holdout` ≥ number of periods; with `param_ids=["does.not.exist"]`; with `targets=[]`;
    - a dataset imported via `/api/datasets/import` with 2 periods, and one where a variable column is entirely empty, then LSQ, Bayes (`n_iter=200, burn=100`), uncertainty, historical validation on it;
    - sensitivity with `param_ids=[]`, with `n=1`, with `month` beyond the horizon;
    - uncertainty with `n_samples=10` and `ranges` where low > high;
    - simulate with `scenario` bodies having `horizon_months=1` and `60`, all interventions at intensity 1, `initial_state` all 0 and all 1;
    - `/api/compare` with a missing scenario id (expect 404);
    - intervention validation with `intervention_period` 0, negative, and beyond the series.
- [ ] **Step 2: Run** `pytest tests/test_robustness.py -v` — record every failing case with its traceback.
- [ ] **Step 3: Implement** the response class (subclass `JSONResponse`, override `render`). For each remaining failing case fix the root cause in the engine (raise `ValueError` with a clear English message where the input is invalid; compute correctly where it is valid). Use superpowers:systematic-debugging per failure.
- [ ] **Step 4: Run** the whole suite — expect all pass.
- [ ] **Step 5: Commit** `git commit -m "Never return 500 or NaN: response guard and input-edge fixes"`.

### Task 4: Bayesian calibration converges by default

**Files:**
- Modify: `backend/twin_engine/calibration.py` (`calibrate_bayes`, possibly `DEFAULT_BAYES_PARAMS`)
- Modify: `backend/api/main.py` (`BayesBody` defaults, only if defaults change)
- Modify: `frontend/components/analytics/CalibrationValidation.tsx` (only if the default form values mirror the backend defaults)
- Test: `backend/tests/test_analytics.py`

**Interfaces:**
- Produces: `calibrate_bayes(...)` keeps its signature and result keys; defaults may change.

- [ ] **Step 1: Write the failing tests** in `test_analytics.py`:
  - `test_bayes_default_converges_on_seeds` parametrized over seeds 42–46: `ds = generate(cfg, months=36, seed=s)`; `res = calibrate_bayes(cfg, ds)` with defaults; assert `res["converged"]`, every `rhat <= 1.1`, and for each parameter `q05 <= res["truth"][id] <= q95`.
  - `test_bayes_default_runtime`: wall time of one default call on seed 42 `< 8.0` s.
  - `test_bayes_short_noisy_dataset_returns_result`: a 6-period dataset with added noise sd 0.1; assert a result dict is returned (converged may be False) and `res["converged"] in (True, False)`.
- [ ] **Step 2: Run** — expect FAIL (R̂ ≈ 1.29 on seed 42 today).
- [ ] **Step 3: Find and fix the root cause** using superpowers:systematic-debugging. Measure per-parameter R̂/ESS first; candidates to test one at a time: proposal covariance frozen too early (adaptation window vs. `burn`), overdispersed starts too wide for the frozen proposal, weakly identified parameter pairs in `DEFAULT_BAYES_PARAMS`, too few post-burn draws. Prefer the change that meets the criteria with the least runtime. Record the cause in the commit message.
- [ ] **Step 4: Run** the three tests and the full suite — expect all pass.
- [ ] **Step 5: Commit** `git commit -m "Bayes: converge with default settings (<root cause>)"`.

### Task 5: Vercel function duration and deployment check

**Files:**
- Modify: `vercel.json`
- Modify: `README.md` (one line: required `DATABASE_URL` from the Neon integration)

- [ ] **Step 1: Look up** the current Vercel docs (Context7) for setting `maxDuration` on a FastAPI service declared under `services` in `vercel.json`.
- [ ] **Step 2: Set** backend `maxDuration` to 60 s in the documented form.
- [ ] **Step 3: Verify** `vercel.json` against the published schema (`$schema` already referenced) with a JSON-schema check, and run `scripts/test_all.sh` minus Playwright: backend pytest, `npx tsc --noEmit`, `npx vitest run` — expect all pass.
- [ ] **Step 4: Run the stack locally** (`uvicorn` + `next dev`) and click through Overview, Lab, Analytics (LSQ, Bayes, Morris) with Playwright `--trace off` e2e (`npx playwright test --trace off`) — expect the 5 specs to pass.
- [ ] **Step 5: Commit and push** `git commit -m "Vercel: allow 60 s for analysis endpoints"`; `git push -u origin claude/wonderful-volta-ccqmk8`.
