# Faz 2 — Sade Mod Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A plain-language default screen at `/`: a detailed procedural 3D school, a 0–100 readiness score with four plain domains, free-editing (sandbox) controls (actions, starting state, external conditions, horizon), month-by-month playback, ready-made scenarios and model-based recommendations. The existing interface stays reachable as "Gelişmiş mod".

**Architecture:** Backend gains one endpoint, `POST /api/recommendations`, that re-uses `simulate()`. The frontend gets a `SimpleShell` (no sidebar) for `/`, a pure helper module `lib/simple.ts` (scenario building, score mapping, season), a `SimplePage`, and a new procedural scene `components/simple/SchoolWorld.tsx`. The old overview moves to `/overview`; `AppShell` switches shell by path.

**Tech Stack:** FastAPI, Next.js 16 / React 19, @react-three/fiber + drei (already installed), zustand, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-simple-mode-and-school-data-design.md` (§5.2)

## Global Constraints

- No new dependencies (frontend or backend).
- `/api/simulate` is called with an unsaved `scenario` body; nothing is persisted unless the user clicks "save as scenario".
- 3D: procedural geometry only; `frameloop="demand"`; no security features (cameras, locks, access points, movement paths).
- Every simple-mode string lives in i18n (`simple.*`, TR and EN, `DictShape` keeps them in sync).
- The synthetic/estimated-data notice stays visible in simple mode.
- Outputs are institutional indicators; wording never implies probability of harm or individual risk.

## Review Focus

1. Fast slider dragging → debounced, stale responses must not overwrite newer ones (request sequence guard).
2. Horizon shortened while playback month > new horizon → month clamps, no undefined index.
3. Recommendations when every intervention is already at or above medium → still returns a list (gain 0), no division by zero when hours are 0.
4. WebGL unavailable → page still usable (2D fallback/notice, score and controls work).
5. Old deep links (`/twin`, `/lab`, …) unchanged; `/overview` renders the old overview.

---

### Task 1: `POST /api/recommendations`

**Files:**
- Modify: `backend/api/main.py`
- Test: `backend/tests/test_recommendations.py` (new)

**Interfaces:**
- Request: `{ "scenario": <scenario dict>, "intensity": 0.5 }`.
- Response: `{ "base_total_end": float, "weakest_domain": "ENV"|"SOC"|"ORG"|"SUP", "domains_end": {...}, "items": [{ "key", "intensity", "total_gain", "domain_gain": {ENV,SOC,ORG,SUP}, "hours_per_month", "gain_per_100h" }] }` sorted by `gain_per_100h` desc then `total_gain` desc.
- For each intervention key: copy scenario, set that key to `max(current, intensity)` from month 0 with ramp 2, open end. `hours_per_month` = extra programme hours / horizon.

- [ ] Write tests: ranking order is consistent with the numbers; all six keys present; when everything is already at 1.0 the gains are 0 and nothing divides by zero; invalid scenario → 422.
- [ ] Implement, run `pytest -q`, commit.

### Task 2: Routing and simple shell

**Files:**
- Move: `frontend/app/page.tsx` → `frontend/app/overview/page.tsx`
- Create: `frontend/app/page.tsx` (renders `SimplePage`)
- Modify: `frontend/components/shell/AppShell.tsx` (path `/` → `SimpleShell`: top bar only, "Gelişmiş mod" link to `/overview`; advanced top bar gets "Sade mod" link to `/`), NAV overview → `/overview`
- Modify: `frontend/e2e/workflow.spec.ts` (overview test goes to `/overview`)

- [ ] Implement, `npx tsc --noEmit`, commit.

### Task 3: Plain-language dictionary and pure helpers

**Files:**
- Modify: `frontend/lib/i18n/en.ts`, `frontend/lib/i18n/tr.ts` (`simple.*`)
- Create: `frontend/lib/simple.ts`
- Test: `frontend/tests/simple.test.ts`

**Interfaces (`lib/simple.ts`):**
- `type Controls = { horizon: number; actions: Record<string, number>; initial: Record<string, number>; external: Record<string, number> }`
- `controlsFromScenario(sc: Scenario): Controls`, `scenarioFromControls(base: Scenario, c: Controls, withActions = true): Scenario`
- `score(v: number | null | undefined): number | null` (0–1 → 0–100 rounded), `dots(v): number` (0–4)
- `monthToSeason(startCalendarMonth: number, m: number): "winter"|"spring"|"summer"|"autumn"`
- `ACTION_LEVELS = [0, 0.25, 0.5, 0.85]` (Kapalı / Az / Orta / Güçlü)

- [ ] Tests first (round trip controls↔scenario, score rounding/null, season mapping, reference scenario has no interventions), implement, vitest, commit.

### Task 4: Simple page — score, controls, playback, recommendations

**Files:**
- Create: `frontend/components/simple/SimplePage.tsx`, `ScorePanel.tsx`, `ControlsPanel.tsx`, `Player.tsx`, `Recommendations.tsx`, `EnvironmentCard.tsx`
- Create: `frontend/lib/useSimulation.ts` (debounced simulate of scenario + reference with a sequence guard)

- [ ] Implement; month clamps when horizon changes; "Sıfırla", "Senaryo olarak kaydet" (`POST /api/scenarios` with `scenario`), ready scenarios from `meta.templates`.
- [ ] `npx tsc --noEmit`, vitest, commit.

### Task 5: Detailed procedural 3D school

**Files:**
- Create: `frontend/components/simple/SchoolWorld.tsx`
- Re-use: `frontend/lib/zones.ts` (`zoneLevel`, `zoneTint`)

- [ ] Main block with window rows, roof, entrance canopy, stair tower, gym, basketball court, garden, seasonal trees, flagpole, car park; shadows; seasonal sky and light; air-quality haze (fog) prop; zone tint from the current month; click a zone → plain explanation panel; `floors`/`classroomsPerWing` props (2–4, 4–10).
- [ ] Screenshot check desktop + mobile, commit.

### Task 6: End-to-end flow

**Files:**
- Modify: `frontend/e2e/workflow.spec.ts`

- [ ] Simple flow: `/` loads score → move an action slider → score/delta changes → play advances month → "Gelişmiş mod" → `/overview` → "Sade mod" back.
- [ ] Full checks: `pytest -q`, `npx tsc --noEmit`, `npx vitest run`, `npx playwright test`; commit; final review.
