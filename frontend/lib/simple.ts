// Pure helpers for the simple screen: plain controls <-> engine scenario, score display, season.
import type { InterventionSchedule, ModelConfig, Scenario, SimResult } from "./types";

export interface Controls {
  horizon: number;
  actions: Record<string, number>;
  initial: Record<string, number>;
  external: Record<string, number>;
  /** Ids of the adverse events that are switched on. */
  adverse: string[];
}

/** Off / Light / Medium / Strong. */
export const ACTION_LEVELS = [0, 0.25, 0.5, 0.85];
export const HORIZONS = [6, 12, 24];
export const DOMAINS = ["ENV", "SOC", "ORG", "SUP"] as const;
export type Domain = (typeof DOMAINS)[number];

const maxIntensity = (ivs: InterventionSchedule[], key: string) =>
  ivs.filter((x) => x.key === key).reduce((a, x) => Math.max(a, x.intensity), 0);

export function controlsFromScenario(sc: Scenario): Controls {
  const actions: Record<string, number> = {};
  for (const iv of sc.interventions) actions[iv.key] = maxIntensity(sc.interventions, iv.key);
  const external: Record<string, number> = {};
  for (const [k, spec] of Object.entries(sc.external ?? {})) {
    const v = spec.value ?? spec.values?.find((x) => x !== null) ?? null;
    if (v !== null && v !== undefined) external[k] = v;
  }
  return { horizon: sc.horizon_months, actions, initial: { ...sc.initial_state }, external, adverse: [...(sc.adverse_events ?? [])] };
}

/**
 * Engine scenario for the plain controls. An action left at its original strength keeps its
 * original schedule (templates may start later); a changed one runs from month 1 with a 2-month ramp.
 * `withActions = false` gives the "no action" reference under the same start state and conditions.
 */
export function scenarioFromControls(base: Scenario, c: Controls, withActions = true): Scenario {
  const interventions: InterventionSchedule[] = [];
  if (withActions) {
    for (const [key, v] of Object.entries(c.actions)) {
      if (!(v > 0)) continue;
      const orig = base.interventions.filter((x) => x.key === key);
      if (orig.length && maxIntensity(orig, key) === v) interventions.push(...orig);
      else interventions.push({ key, intensity: v, start_month: 1, ramp_months: 2, end_month: null });
    }
  }
  return {
    ...base,
    horizon_months: c.horizon,
    initial_state: { ...c.initial },
    external: Object.fromEntries(Object.entries(c.external).map(([k, v]) => [k, { value: v }])),
    interventions,
    adverse_events: c.adverse,
  };
}

export function score(v: number | null | undefined): number | null {
  return v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 100);
}

/** Lower limits of the "fair" and "good" display bands (0–100). Plain wording only, not an assessment standard. */
export const BANDS = { fair: 55, good: 70 } as const;
export type Status = "good" | "fair" | "weak";

export function status(v: number | null | undefined): Status | null {
  const s = score(v);
  return s === null ? null : s >= BANDS.good ? "good" : s >= BANDS.fair ? "fair" : "weak";
}

export const BAND_COLOR: Record<Status, string> = { weak: "#d65048", fair: "#e8a840", good: "#60b25c" };

/** Band colour, shared by the score bars and the 3D model (grey when missing). */
export function levelColor(v: number | null | undefined): string {
  const s = status(v);
  return s ? BAND_COLOR[s] : "#9aa3ad";
}

export interface Weights { domain: Record<Domain, number>; within: Record<string, number> }

/** The engine's score weights, normalised: domains sum to 1, indicators sum to 1 inside each domain. */
export function scoreWeights(config: ModelConfig, overrides: Record<string, number> = {}): Weights {
  const raw = DOMAINS.map((d) => {
    const id = `weights.domain.${d}`;
    return Math.max(0, overrides[id] ?? config.parameters.find((p) => p.id === id)?.value ?? 1);
  });
  const sum = raw.reduce((a, b) => a + b, 0);
  const within: Record<string, number> = {};
  for (const d of config.domains) {
    const w = d.variables.map((s) => config.variable_weights[s] ?? 1);
    const t = w.reduce((a, b) => a + b, 0);
    d.variables.forEach((s, i) => { within[s] = w[i] / t; });
  }
  return { domain: Object.fromEntries(DOMAINS.map((d, i) => [d, sum > 0 ? raw[i] / sum : 1 / DOMAINS.length])) as Record<Domain, number>, within };
}

/**
 * Exact split of a score difference by indicator, in points: the score is a weighted mean, so
 * (value − reference) · indicator share · domain share · 100 adds up to the total difference.
 */
export function scoreChanges(config: ModelConfig, w: Weights, run: SimResult, month: number, ref: SimResult, refMonth: number): { key: string; points: number }[] {
  return config.domains
    .flatMap((d) => d.variables.map((key) => {
      const a = run.variables[key]?.[month], b = ref.variables[key]?.[refMonth];
      return { key, points: a == null || b == null ? 0 : (a - b) * w.within[key] * w.domain[d.id] * 100 };
    }))
    .sort((x, y) => Math.abs(y.points) - Math.abs(x.points));
}

export type Season = "winter" | "spring" | "summer" | "autumn";

/** Calendar month (1–12) of simulation month m when month 0 is `startMonth`. */
export function calendarMonth(startMonth: number, m: number): number {
  return ((startMonth - 1 + m) % 12 + 12) % 12 + 1;
}

export function monthToSeason(startMonth: number, m: number): Season {
  const cm = calendarMonth(startMonth, m);
  return cm === 12 || cm <= 2 ? "winter" : cm <= 5 ? "spring" : cm <= 8 ? "summer" : "autumn";
}

export function nearestLevel(v: number): number {
  return ACTION_LEVELS.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(ACTION_LEVELS[best] - v) ? i : best), 0);
}
