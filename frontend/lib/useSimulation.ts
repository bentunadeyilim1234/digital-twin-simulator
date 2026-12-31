"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { scenarioFromControls, type Controls } from "./simple";
import type { AdverseResult, Scenario, SimResult } from "./types";

export interface RecItem {
  key: string;
  intensity: number;
  total_gain: number;
  domain_gain: Record<string, number>;
  hours_per_month: number;
  gain_per_100h: number;
}
export interface Recs { base_total_end: number; domains_end: Record<string, number>; weakest_domain: string; items: RecItem[] }

/**
 * Debounced simulation of the plain controls plus the "no action" reference, then recommendations.
 * A sequence number drops responses that arrive after a newer change.
 */
export function useSimulation(base: Scenario | null, controls: Controls | null, delay = 250) {
  const [run, setRun] = useState<SimResult | null>(null);
  const [ref, setRef] = useState<SimResult | null>(null);
  const [recs, setRecs] = useState<Recs | null>(null);
  const [adverse, setAdverse] = useState<AdverseResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    if (!base || !controls) return;
    const id = ++seq.current;
    const live = () => id === seq.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      try {
        const sc = scenarioFromControls(base, controls);
        const [a, b, adv] = await Promise.all([
          api.post<SimResult>("/simulate", { scenario: sc }),
          api.post<SimResult>("/simulate", { scenario: scenarioFromControls(base, controls, false) }),
          api.post<AdverseResult>("/adverse", { scenario: sc }),
        ]);
        if (!live()) return;
        setRun(a);
        setRef(b);
        setAdverse(adv);
        setError(null);
        setBusy(false);
        const r = await api.post<Recs>("/recommendations", { scenario: sc });
        if (live()) setRecs(r);
      } catch (e) {
        if (live()) {
          setError(e);
          setBusy(false);
        }
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [base, controls, delay]);

  return { run, ref, recs, adverse, error, busy };
}
