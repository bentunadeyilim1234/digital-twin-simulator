"use client";

import { useState } from "react";
import { Check, Coins, GraduationCap, NotebookPen, Scale, Users, Wrench, type LucideIcon } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import type { AdverseResult } from "@/lib/types";
import { cn } from "@/components/ui";

const ICON: Record<string, LucideIcon> = { maintenance: Wrench, unfairness: Scale, training_stop: GraduationCap, budget_cut: Coins, turnover: Users, exam_load: NotebookPen };
type Metric = "score" | "backlog";
const METRICS: Metric[] = ["score", "backlog"];
/** Below this an interaction is shown as "no effect on each other": 0.3 points, 1 piece of work. */
const SMALL: Record<Metric, number> = { score: 0.3, backlog: 1 };

/** Switches for the adverse events, plus ready-made combinations. */
export function AdversePanel({ active, onChange }: { active: string[]; onChange: (ids: string[]) => void }) {
  const { t, pick } = useI18n();
  const spec = useApp((s) => s.meta)?.adverse;
  if (!spec) return null;
  const same = (ids: string[]) => ids.length === active.length && ids.every((x) => active.includes(x));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {spec.sets.map((s) => (
          <button key={s.id} aria-pressed={same(s.events)} onClick={() => onChange(same(s.events) ? [] : s.events)} data-testid={`adverse-set-${s.id}`}
            className={cn("rounded-full border px-2.5 py-1 text-xs", same(s.events) ? "border-[#f07167] bg-[#4a1f1b] text-[#ffc9c3]" : "border-line text-ink-2 hover:text-ink")}>{pick(s.labels)}</button>
        ))}
      </div>
      {spec.events.map((e) => {
        const on = active.includes(e.id), Icon = ICON[e.id] ?? Wrench;
        return (
          <button key={e.id} role="switch" aria-checked={on} data-testid={`adverse-${e.id}`} onClick={() => onChange(on ? active.filter((x) => x !== e.id) : [...active, e.id])}
            className={cn("flex w-full items-start gap-2.5 rounded-md border p-2.5 text-left", on ? "border-[#f07167] bg-[#2b1715]" : "border-line bg-panel-2 hover:border-line-strong")}>
            <Icon size={17} className={cn("mt-0.5 shrink-0", on ? "text-[#f09a9a]" : "text-muted")} aria-hidden />
            <span className="min-w-0 flex-1"><span className="block text-sm font-medium text-ink">{pick(e.labels)}</span><span className="block text-xs text-ink-2">{pick(e.description)}</span></span>
            <span className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded border", on ? "border-[#f07167] bg-[#a13a32] text-white" : "border-line-strong")} aria-hidden>{on && <Check size={13} />}</span>
          </button>
        );
      })}
    </div>
  );
}

/** One by one versus together, and the table of every pair. */
export function AdverseEffects({ data }: { data: AdverseResult | null }) {
  const { t, pick, lang } = useI18n();
  const spec = useApp((s) => s.meta)?.adverse;
  const [metric, setMetric] = useState<Metric>("score");
  if (!data || !spec || data.active.length === 0) return null;
  // Losses are shown as positive "damage": points lost, or extra waiting work.
  const k = metric === "score" ? -100 : 1;
  const n = (v: number) => (Math.abs(v) < 0.05 ? 0 : v).toLocaleString(lang, { maximumFractionDigits: 1 });
  const name = (id: string) => pick(spec.events.find((e) => e.id === id)?.labels);
  const sum = data.sum_single[metric] * k, both = data.together[metric] * k, extra = both - sum;
  const verdict = Math.abs(extra) < SMALL[metric] ? "none" : extra > 0 ? "worse" : "milder";
  const bars = [
    ...data.active.map((id) => ({ id, label: name(id), v: data.single[id][metric] * k, c: "#8b95a3" })),
    ...(data.active.length > 1 ? [{ id: "sum", label: t("adverse.sum"), v: sum, c: "#c9a15a" }, { id: "both", label: t("adverse.both"), v: both, c: "#f07167" }] : []),
  ];
  const max = Math.max(...bars.map((b) => Math.abs(b.v)), 0.1);
  const ids = spec.events.map((e) => e.id);
  const pair = (a: string, b: string) => (data.pairs.find((p) => (p.a === a && p.b === b) || (p.a === b && p.b === a))?.[metric] ?? 0) * k;
  const peak = Math.max(...data.pairs.map((p) => Math.abs(p[metric] * k)), SMALL[metric] * 4);
  return (
    <section className="rounded-lg border border-line bg-panel p-3" data-testid="adverse-effects">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{t("adverse.effects")}</h2>
        <div className="flex gap-0.5 rounded-md border border-line p-0.5" role="group" aria-label={t("adverse.effects")}>
          {METRICS.map((x) => (
            <button key={x} aria-pressed={metric === x} onClick={() => setMetric(x)} data-testid={`metric-${x}`} className={cn("rounded px-2 py-1 text-[13px]", metric === x ? "bg-panel-3 text-ink" : "text-muted hover:text-ink")}>{t(`adverse.metric.${x}`)}</button>
          ))}
        </div>
      </div>
      <p className="mt-0.5 text-[13px] text-muted">{t("adverse.effectsHelp", { n: data.horizon })}</p>
      <div className="mt-3 grid gap-5 xl:grid-cols-2">
        <div>
          <ul className="space-y-1.5 text-[13px]">
            {bars.map((b) => (
              <li key={b.id} className={cn("grid grid-cols-[minmax(0,1fr)_minmax(60px,110px)_44px] items-center gap-2", b.id === "sum" && "border-t border-line pt-1.5")}>
                <span className={b.id === "both" ? "font-semibold text-ink" : "text-ink-2"}>{b.label}</span>
                <span className="h-2.5 rounded-full bg-panel-3" aria-hidden><span className="block h-full rounded-full" style={{ width: `${(Math.max(0, b.v) / max) * 100}%`, background: b.c }} /></span>
                <span className="text-right tabular-nums text-ink" data-testid={`effect-${b.id}`}>{n(b.v)}</span>
              </li>
            ))}
          </ul>
          {data.active.length > 1 && <p className={cn("mt-2 rounded-md border p-2 text-[13px]", verdict === "worse" ? "border-[#7a322c] bg-[#2b1715] text-[#ffc9c3]" : "border-line bg-panel-2 text-ink-2")} data-testid="adverse-verdict" data-verdict={verdict}>{t(`adverse.verdict.${verdict}`, { x: `${n(Math.abs(extra))} ${t(`adverse.metricUnit.${metric}`)}` })}</p>}
        </div>
        <div>
          <h3 className="text-[13px] font-semibold text-ink">{t("adverse.pairs")}</h3>
          <div className="mt-1 overflow-x-auto">
            <table className="w-full text-xs" data-testid="adverse-matrix">
              <thead><tr><td />{ids.map((b, i) => <th key={b} scope="col" className="w-10 pb-1 text-center font-semibold text-ink-2"><span aria-label={name(b)} title={name(b)}>{i + 1}</span></th>)}</tr></thead>
              <tbody>
                {ids.map((a, i) => (
                  <tr key={a}>
                    <th scope="row" className={cn("pr-2 text-left font-normal", data.active.includes(a) ? "text-ink" : "text-muted")}><b>{i + 1}</b> {name(a)}</th>
                    {ids.map((b, j) => {
                      if (j > i) return <td key={b} />;
                      const v = i === j ? data.single[a][metric] * k : pair(a, b);
                      const bg = i === j ? "#2a313b" : Math.abs(v) < SMALL[metric] ? "#181d24" : `color-mix(in srgb, ${v > 0 ? "#b3392f" : "#2a6db0"} ${Math.round(25 + (Math.abs(v) / peak) * 75)}%, #181d24)`;
                      return <td key={b} title={i === j ? name(a) : `${name(a)} + ${name(b)}`} className="h-8 border border-panel text-center tabular-nums text-white" style={{ background: bg }}>{i !== j && v >= 0.05 ? "+" : ""}{n(v)}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1.5 text-xs text-muted">{t("adverse.pairsHelp")}</p>
        </div>
      </div>
    </section>
  );
}
