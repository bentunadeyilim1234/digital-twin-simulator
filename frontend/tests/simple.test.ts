import { describe, expect, it } from "vitest";
import type { ModelConfig, SimResult } from "@/lib/types";
import { calendarMonth, levelColor, controlsFromScenario, monthToSeason, nearestLevel, scenarioFromControls, score, scoreChanges, scoreWeights, status } from "@/lib/simple";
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
      external: { resource_availability: 0.6, staff_turnover: 0.2 }, adverse: [],
    });
  });

  it("adverse events reach the scenario and its no-action reference", () => {
    const c = { ...controlsFromScenario(base), adverse: ["turnover"] };
    expect(scenarioFromControls(base, c).adverse_events).toEqual(["turnover"]);
    expect(scenarioFromControls(base, c, false).adverse_events).toEqual(["turnover"]);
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

  it("status follows the value", () => {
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

  it("colour matches the weak / fair / good band and is grey when missing", () => {
    expect(levelColor(0.54)).toBe("#d65048");
    expect(levelColor(0.55)).toBe("#e8a840");
    expect(levelColor(0.7)).toBe("#60b25c");
    expect(levelColor(null)).toBe("#9aa3ad");
  });
});

describe("score breakdown", () => {
  const config = {
    domains: [{ id: "ENV", variables: ["E", "F"] }, { id: "SOC", variables: ["C"] }, { id: "ORG", variables: ["A"] }, { id: "SUP", variables: ["S"] }],
    variable_weights: { E: 3, F: 1, C: 1, A: 1, S: 1 },
    parameters: [["ENV", 0.4], ["SOC", 0.2], ["ORG", 0.2], ["SUP", 0.2]].map(([d, value]) => ({ id: `weights.domain.${d}`, value })),
  } as unknown as ModelConfig;
  const run = { variables: { E: [0.4, 0.8], F: [0.5, 0.3], C: [0.6, 0.6], A: [0.2, 0.7], S: [0.9, 0.8] } } as unknown as SimResult;
  const total = (m: number) => {
    const v = run.variables as Record<string, number[]>;
    return 0.4 * (0.75 * v.E[m] + 0.25 * v.F[m]) + 0.2 * (v.C[m] + v.A[m] + v.S[m]);
  };

  it("indicator changes add up exactly to the change of the total", () => {
    const ch = scoreChanges(config, scoreWeights(config), run, 1, run, 0);
    expect(ch.reduce((a, c) => a + c.points, 0)).toBeCloseTo((total(1) - total(0)) * 100, 9);
    expect(ch[0].key).toBe("E");
  });

  it("weights are normalised and follow scenario overrides", () => {
    const w = scoreWeights(config, { "weights.domain.ENV": 0 });
    expect(w.domain.ENV).toBe(0);
    expect(w.domain.SOC).toBeCloseTo(1 / 3);
    expect(w.within.E).toBe(0.75);
  });
});
