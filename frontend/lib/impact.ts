// Impact map: how adverse events travel through the model's own relationships (presentation only).
import type { AdverseResult, AdverseSpec, ModelConfig } from "./types";

export const MAP_W = 1170;
export const MAP_H = 645;

/** Centres of the boxes: events on the left, then the places they hit first, then what follows. */
export const EVENT_POS: Record<string, [number, number]> = {
  maintenance: [105, 100], unfairness: [105, 230], training_stop: [105, 332], budget_cut: [105, 430], turnover: [105, 515], exam_load: [105, 608],
};
export const NODE_POS: Record<string, [number, number]> = {
  F: [345, 35], O: [345, 100], M: [345, 165], J: [345, 230], TR: [345, 300], IF: [345, 365], S: [345, 455], I: [345, 608],
  E: [585, 100], P: [585, 270], K: [585, 365], mu: [585, 462], Q: [585, 608],
  L: [825, 400], R: [825, 512],
  C: [1065, 130], T: [1065, 260], H: [1065, 370], A: [1065, 480],
};
/** Requests and waiting work: a rise is bad. Every other box is better when higher. */
const BAD_UP = new Set(["I", "Q"]);
const STOCK_FLOW = [["I", "Q", 1], ["mu", "Q", -1], ["S", "mu", 1], ["Q", "R", -1]] as const;

const at = (s: (number | null)[] | undefined, m: number) => s?.[Math.min(m, (s?.length ?? 1) - 1)] ?? 0;

/** Change of a box against the calm school, on a comparable 0–1 scale (signed as the quantity itself). */
export function change(r: AdverseResult, id: string, m: number): number {
  if (id === "Q") return at(r.flows.backlog_pressure, m);
  if (id === "I" || id === "mu") return at(r.flows[id], m) / Math.max(at(r.calm.flows[id], Math.max(1, m)), 1);
  return at(r.variables[id], m);
}

/** > 0: this box is worse off than in the calm school. */
export const harm = (r: AdverseResult, id: string, m: number) => change(r, id, m) * (BAD_UP.has(id) ? 1 : -1);

export interface Link { id: string; from: string; to: string; weight: number; harm: number }

/** Model relationships between the boxes; `harm` > 0 passes damage on, < 0 relieves the target. */
export function links(config: ModelConfig, r: AdverseResult, m: number): Link[] {
  const rel: (readonly [string, string, number])[] = config.edges
    .filter((e) => e.enabled && e.kind !== "structural")
    .map((e) => [e.source === "Qp" ? "Q" : e.source, e.target, e.sign * e.coefficient] as const);
  return [...rel, ...STOCK_FLOW]
    .filter(([a, b]) => a in NODE_POS && b in NODE_POS)
    .map(([from, to, weight]) => ({ id: `${from}-${to}`, from, to, weight, harm: weight * change(r, from, m) * (BAD_UP.has(to) ? 1 : -1) }));
}

/** Boxes an event acts on directly, through the external condition or the indicator it changes. */
export function eventTargets(config: ModelConfig, spec: AdverseSpec, id: string): string[] {
  const e = spec.events.find((x) => x.id === id);
  if (!e) return [];
  const ext = config.edges.filter((x) => x.enabled && x.source in e.external).map((x) => x.target);
  return [...Object.keys(e.context), ...ext].filter((x) => x in NODE_POS);
}

/** The most damaged boxes, worst first. */
export function worst(r: AdverseResult, m: number, n = 3): string[] {
  return Object.keys(NODE_POS).filter((k) => harm(r, k, m) >= 0.005).sort((a, b) => harm(r, b, m) - harm(r, a, m)).slice(0, n);
}
