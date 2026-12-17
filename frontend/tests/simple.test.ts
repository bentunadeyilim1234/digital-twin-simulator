import { describe, expect, it } from "vitest";
import { calendarMonth, levelColor, controlsFromScenario, dots, monthToSeason, nearestLevel, scenarioFromControls, score, status } from "@/lib/simple";
import type { Scenario } from "@/lib/types";

const base: Scenario = {
  id: "s1", name: "Template", description: "", notes: "", template_id: "S2", is_baseline: false,
  horizon_months: 12, initial_state: { E: 0.7, T: 0.5 }, initial_stock: { Q: 8 }, variable_modes: {}, overrides: {},
  context_schedule: {}, parameter_overrides: {}, dataset_id: null, dataset_anchor: "latest",
  external: { resource_availability: { value: 0.6 }, staff_turnover: { values: [null, 0.2, 0.3] } },
  interventions: [
    { key: "U_access", intensity: 0.6, start_month: 3, ramp_months: 2, end_month: null },
    { key: "U_training", intensity: 0.4, start_month: 1, ramp_months: 1, end_month: 6 },
  ],
};

describe("simple controls", () => {
  it("reads the plain controls out of a scenario", () => {
    const c = controlsFromScenario(base);
    expect(c).toEqual({
      horizon: 12, initial: { E: 0.7, T: 0.5 },
      actions: { U_access: 0.6, U_training: 0.4 },
      external: { resource_availability: 0.6, staff_turnover: 0.2 },
    });
  });

  it("round trip keeps the original schedule of unchanged actions", () => {
    const sc = scenarioFromControls(base, controlsFromScenario(base));
    expect(sc.interventions).toEqual(base.interventions);
  });

  it("a changed action starts at month 1 with a 2-month ramp; zero removes it", () => {
    const c = controlsFromScenario(base);
    c.actions.U_access = 0.85;
    c.actions.U_training = 0;
    c.actions.U_capacity = 0.25;
    const sc = scenarioFromControls(base, c);
    expect(sc.interventions).toEqual([
      { key: "U_access", intensity: 0.85, start_month: 1, ramp_months: 2, end_month: null },
      { key: "U_capacity", intensity: 0.25, start_month: 1, ramp_months: 2, end_month: null },
    ]);
  });

  it("reference has no actions but the same start state, conditions and horizon", () => {
    const c = { ...controlsFromScenario(base), horizon: 24, initial: { E: 0.3, T: 0.5 } };
    const ref = scenarioFromControls(base, c, false);
    expect(ref.interventions).toEqual([]);
    expect(ref.horizon_months).toBe(24);
    expect(ref.initial_state.E).toBe(0.3);
    expect(ref.external.staff_turnover).toEqual({ value: 0.2 });
    expect(base.initial_state.E).toBe(0.7); // base not mutated
  });
});

describe("display helpers", () => {
  it("score rounds 0–1 to 0–100 and keeps missing values missing", () => {
    expect(score(0.6284)).toBe(63);
    expect(score(null)).toBeNull();
    expect(score(Number.NaN)).toBeNull();
  });

  it("dots and status follow the value", () => {
    expect(dots(0.4)).toBe(0);
    expect(dots(0.9)).toBe(4);
    expect(dots(null)).toBe(0);
    expect(status(0.75)).toBe("good");
    expect(status(0.6)).toBe("fair");
    expect(status(0.5)).toBe("weak");
    expect(nearestLevel(0.6)).toBe(2);
  });

  it("maps simulation months to seasons from a September start", () => {
    expect(calendarMonth(9, 0)).toBe(9);
    expect(calendarMonth(9, 4)).toBe(1);
    expect(monthToSeason(9, 0)).toBe("autumn");
    expect(monthToSeason(9, 3)).toBe("winter");
    expect(monthToSeason(9, 6)).toBe("spring");
    expect(monthToSeason(9, 10)).toBe("summer");
    expect(monthToSeason(9, 24)).toBe("autumn");
  });

  it("zone colour runs red → amber → green and grey when missing", () => {
    expect(levelColor(0.4)).toBe("#d65048");
    expect(levelColor(0.65)).toBe("#e8a840");
    expect(levelColor(0.9)).toBe("#60b25c");
    expect(levelColor(null)).toBe("#9aa3ad");
  });
});
