// Pure helpers for the simple screen: plain controls <-> engine scenario, score display, season.
import type { InterventionSchedule, Scenario } from "./types";
import { levelToRamp } from "./zones";

export interface Controls {
  horizon: number;
  actions: Record<string, number>;
  initial: Record<string, number>;
  external: Record<string, number>;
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
  return { horizon: sc.horizon_months, actions, initial: { ...sc.initial_state }, external };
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
  };
}

export function score(v: number | null | undefined): number | null {
  return v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 100);
}

/** 0–4 filled dots on the same display range as the 3D tint. */
export function dots(v: number | null | undefined): number {
  const r = levelToRamp(v ?? null);
  return r === null ? 0 : Math.round(r * 4);
}

/** Display bands for plain words (not an assessment standard). */
export function status(v: number | null | undefined): "good" | "fair" | "weak" | null {
  const s = score(v);
  return s === null ? null : s >= 70 ? "good" : s >= 55 ? "fair" : "weak";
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

const RAMP: [number, number, number][] = [[214, 80, 72], [232, 168, 64], [96, 178, 92]]; // weak red → fair amber → good green

/** Zone colour for a 0–1 level on the shared display range (grey when missing). */
export function levelColor(v: number | null | undefined): string {
  const r = levelToRamp(v ?? null);
  if (r === null) return "#9aa3ad";
  const seg = r < 0.5 ? 0 : 1;
  const f = r < 0.5 ? r / 0.5 : (r - 0.5) / 0.5;
  const c = RAMP[seg].map((a, i) => Math.round(a + (RAMP[seg + 1][i] - a) * f));
  return `#${c.map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}
