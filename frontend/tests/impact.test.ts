import { describe, expect, it } from "vitest";
import { EVENT_POS, eventTargets, harm, links, NODE_POS, worst } from "@/lib/impact";
import type { AdverseResult, AdverseSpec, ModelConfig } from "@/lib/types";
import model from "../../backend/config/model_config.json";
import spec from "../../backend/config/adverse_events.json";

const config = model as unknown as ModelConfig, events = spec as unknown as AdverseSpec;
const zero = Object.fromEntries(config.variables.map((v) => [v.symbol, [0, 0]]));
const r = {
  horizon: 1, active: ["turnover"], calm: { TOTAL: [0.6, 0.6], flows: { I: [null, 50], Q: [20, 20], mu: [50, 50] } },
  variables: { ...zero, K: [0, -0.1], T: [0, -0.02] }, flows: { I: [null, 0], Q: [0, 10], mu: [0, -5], backlog_pressure: [0, 0.2] },
} as unknown as AdverseResult;

describe("impact map", () => {
  it("every event has a place on the map and at least one target", () => {
    for (const e of events.events) {
      expect(EVENT_POS[e.id], e.id).toBeDefined();
      expect(eventTargets(config, events, e.id).length, e.id).toBeGreaterThan(0);
    }
    expect(eventTargets(config, events, "turnover").sort()).toEqual(["K", "S"]);
  });
  it("shows all 16 indicators and the work flow", () => {
    expect(Object.keys(NODE_POS).sort()).toEqual([...config.variables.map((v) => v.symbol), "I", "Q", "mu"].sort());
  });
  it("lower indicators and more waiting work count as harm; fewer requests as relief", () => {
    expect(harm(r, "K", 1)).toBeCloseTo(0.1);
    expect(harm(r, "Q", 1)).toBeCloseTo(0.2);
    expect(worst(r, 1, 2)).toEqual(["Q", "K"]);
    expect(worst(r, 0)).toEqual([]);
    const l = Object.fromEntries(links(config, r, 1).map((x) => [x.id, x.harm]));
    expect(l["K-P"]).toBeGreaterThan(0);
    expect(l["mu-Q"]).toBeGreaterThan(0); // slower work → more waiting
    expect(l["Q-T"]).toBeGreaterThan(0); // more waiting → less trust
    expect(l["E-C"]).toBeCloseTo(0);
  });
});
