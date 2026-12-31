"use client";

// The score, opened up step by step: total → 4 areas → 16 indicators, plus why it changed.
// Every number is the engine's; the only arithmetic here is the exact split of its weighted mean.
import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, CircleHelp } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { BAND_COLOR, BANDS, DOMAINS, levelColor, score, scoreChanges, scoreWeights, status, type Domain, type Status, type Weights } from "@/lib/simple";
import type { ModelConfig, SimResult } from "@/lib/types";
import { cn, Dialog, Spinner } from "@/components/ui";

const TONE: Record<Status, string> = { good: "text-[#7fd47f]", fair: "text-[#f0c070]", weak: "text-[#f09a9a]" };

export function Delta({ v, digits = 0 }: { v: number | null; digits?: number }) {
  const { lang } = useI18n();
  if (v === null) return null;
  const r = Number(v.toFixed(digits));
  const tone = r > 0 ? "text-[#7fd47f]" : r < 0 ? "text-[#f09a9a]" : "text-muted";
  return <span className={cn("whitespace-nowrap tabular-nums", tone)}>{r > 0 ? "▲ +" : r < 0 ? "▼ −" : "± "}{Math.abs(r).toLocaleString(lang)}</span>;
}

export function StatusWord({ v }: { v: number | null | undefined }) {
  const { t } = useI18n();
  const st = status(v);
  return st && <span className={cn("text-sm font-medium", TONE[st])}>{t(`simple.${st}`)}</span>;
}

/** 0–100 bar in the band colour, with ticks where "fair" and "good" begin. */
export function ScoreBar({ v, className }: { v: number | null | undefined; className?: string }) {
  return (
    <div className={cn("relative h-2 overflow-hidden rounded-full bg-panel-3", className)} aria-hidden>
      <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${score(v) ?? 0}%`, background: levelColor(v) }} />
      {[BANDS.fair, BANDS.good].map((b) => <span key={b} className="absolute top-0 h-full w-0.5 bg-panel" style={{ left: `${b}%` }} />)}
    </div>
  );
}

/** Plain name of anything that can influence an indicator. */
function useNames() {
  const { t, pick } = useI18n();
  return (config: ModelConfig, key: string) => {
    for (const block of ["names", "actionNames", "drivers"]) {
      const s = t(`simple.${block}.${key}`);
      if (!s.startsWith("simple.")) return s;
    }
    return pick(config.external_conditions.find((x) => x.key === key)?.labels, key);
  };
}

export function IndicatorRow({ sym, value, start, share }: { sym: string; value: number | null; start?: number | null; share?: number }) {
  const { t } = useI18n();
  const config = useApp((s) => s.config)!;
  const name = useNames();
  const [open, setOpen] = useState(false);
  const drivers = config.edges.filter((e) => e.target === sym && e.enabled && e.source !== sym);
  return (
    <li>
      <button className="w-full rounded px-1 py-1 text-left hover:bg-panel-2" onClick={() => setOpen(!open)} aria-expanded={open} data-testid={`indicator-${sym}`}>
        <span className="flex items-baseline justify-between gap-2 text-sm">
          <span className="text-ink">{name(config, sym)}</span>
          <span className="flex shrink-0 items-baseline gap-2"><StatusWord v={value} /><b className="w-7 text-right tabular-nums text-ink">{score(value) ?? "–"}</b></span>
        </span>
        <ScoreBar v={value} className="mt-1 h-1.5" />
      </button>
      {open && (
        <div className="mb-2 ml-1 space-y-1 border-l-2 border-line-strong pl-2.5 text-[13px] text-ink-2">
          <p>{t(`simple.vars.${sym}`)}</p>
          {start !== undefined && <p>{t("simple.sinceStart")}: <Delta v={value === null || start === null ? null : (value - start) * 100} digits={1} /></p>}
          {share !== undefined && <p>{t("simple.shareInArea", { p: Math.round(share * 100) })}</p>}
          {drivers.length > 0 ? (
            <div>{t("simple.drivers.title")}
              <ul className="mt-0.5 flex flex-wrap gap-1">
                {drivers.map((e) => (
                  <li key={e.id} className="rounded bg-panel-3 px-1.5 py-0.5 text-xs">
                    <span className={e.sign > 0 ? "text-[#7fd47f]" : "text-[#f09a9a]"} aria-label={t(e.sign > 0 ? "simple.drivers.raises" : "simple.drivers.lowers")}>{e.sign > 0 ? "▲" : "▼"}</span> {name(config, e.source)}
                  </li>
                ))}
              </ul>
            </div>
          ) : <p>{t("simple.drivers.none")}</p>}
        </div>
      )}
    </li>
  );
}

function Area({ d, run, month, weights }: { d: Domain; run: SimResult; month: number; weights: Weights }) {
  const { t } = useI18n();
  const config = useApp((s) => s.config)!;
  const [open, setOpen] = useState(false);
  const v = run.indices[d]?.[month] ?? null;
  return (
    <li className="rounded-md border border-line" data-testid={`simple-domain-${d}`}>
      <button className="w-full px-2.5 py-2 text-left hover:bg-panel-2" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="flex items-center justify-between gap-2">
          <span className="text-sm font-medium text-ink">{t(`simple.domains.${d}`)}</span>
          <span className="flex shrink-0 items-center gap-2">
            <StatusWord v={v} /><b className="w-7 text-right tabular-nums text-ink">{score(v) ?? "–"}</b>
            <ChevronDown size={15} className={cn("text-muted transition-transform", open && "rotate-180")} />
          </span>
        </span>
        <ScoreBar v={v} className="mt-1.5" />
      </button>
      {open && (
        <div className="border-t border-line px-1.5 py-2">
          <p className="mb-1 px-1 text-[13px] text-muted">{t(`simple.domainHelp.${d}`)} {t("simple.tapIndicator")}</p>
          <ul>
            {(config.domains.find((x) => x.id === d)?.variables ?? []).map((k) => (
              <IndicatorRow key={k} sym={k} value={run.variables[k]?.[month] ?? null} start={run.variables[k]?.[0] ?? null} share={weights.within[k]} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

function Changes({ run, noAction, month, weights }: { run: SimResult; noAction: SimResult; month: number; weights: Weights }) {
  const { t, lang } = useI18n();
  const config = useApp((s) => s.config)!;
  const name = useNames();
  const [vs, setVs] = useState<"start" | "none">("start");
  const items = scoreChanges(config, weights, run, month, vs === "start" ? run : noAction, vs === "start" ? 0 : month);
  const top = items.filter((x) => Math.abs(x.points) >= 0.05).slice(0, 5);
  const total = items.reduce((a, x) => a + x.points, 0);
  const rest = total - top.reduce((a, x) => a + x.points, 0);
  const max = Math.max(...top.map((x) => Math.abs(x.points)), 0.1);
  return (
    <div className="mt-3 border-t border-line pt-3" data-testid="score-changes">
      <h3 className="text-sm font-semibold text-ink">{t("simple.why.title")}</h3>
      <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-md border border-line p-0.5" role="group" aria-label={t("simple.why.title")}>
        {(["start", "none"] as const).map((k) => (
          <button key={k} aria-pressed={vs === k} onClick={() => setVs(k)} data-testid={`why-${k}`}
            className={cn("rounded px-1 py-1 text-[13px]", vs === k ? "bg-panel-3 text-ink" : "text-muted hover:text-ink")}>{t(`simple.why.${k}`)}</button>
        ))}
      </div>
      {top.length === 0 ? <p className="mt-2 text-[13px] text-muted">{t(vs === "start" ? "simple.why.sameStart" : "simple.why.sameNone")}</p> : (
        <ul className="mt-2 space-y-1.5 text-[13px]">
          {top.map((x) => (
            <li key={x.key} className="grid grid-cols-[minmax(0,1fr)_70px_52px] items-center gap-2">
              <span className="text-ink-2">{name(config, x.key)}</span>
              <span className="h-1.5 rounded-full bg-panel-3" aria-hidden>
                <span className="block h-full rounded-full" style={{ width: `${(Math.abs(x.points) / max) * 100}%`, background: x.points > 0 ? BAND_COLOR.good : BAND_COLOR.weak }} />
              </span>
              <span className="text-right"><Delta v={x.points} digits={1} /></span>
            </li>
          ))}
          {Math.abs(rest) >= 0.05 && <li className="flex justify-between text-muted"><span>{t("simple.why.rest")}</span><Delta v={rest} digits={1} /></li>}
          <li className="flex justify-between border-t border-line pt-1.5 font-medium text-ink"><span>{t("simple.why.total")}</span>
            <span>{t("simple.why.points", { p: `${total > 0 ? "+" : ""}${total.toLocaleString(lang, { maximumFractionDigits: 1 })}` })}</span></li>
        </ul>
      )}
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-sm font-bold text-white" aria-hidden>{n}</span>
      <div className="min-w-0 flex-1"><h3 className="font-semibold text-ink">{title}</h3><div className="mt-1 space-y-2">{children}</div></div>
    </li>
  );
}

/** Worked example of the calculation with the numbers currently on screen. */
function HowDialog({ open, onOpenChange, run, month, weights }: { open: boolean; onOpenChange: (o: boolean) => void; run: SimResult; month: number; weights: Weights }) {
  const { t, lang } = useI18n();
  const config = useApp((s) => s.config)!;
  const name = useNames();
  const n1 = (v: number | null | undefined) => (v == null ? "–" : (v * 100).toLocaleString(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  const pc = (w: number) => t("simple.how.percent", { p: (w * 100).toLocaleString(lang, { maximumFractionDigits: 1 }) });
  const areas = DOMAINS.map((d) => ({ d, v: run.indices[d]?.[month] ?? null, vars: config.domains.find((x) => x.id === d)?.variables ?? [] }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t("simple.how.title")} wide>
      <div data-testid="how-dialog" className="text-sm leading-relaxed text-ink-2">
        <p className="mb-4">{t("simple.how.intro", { m: month })}</p>
        <ol className="space-y-5">
          <Step n={1} title={t("simple.how.s1")}><p>{t("simple.how.s1text")}</p></Step>
          <Step n={2} title={t("simple.how.s2")}>
            <p>{t("simple.how.s2text")}</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {areas.map(({ d, v, vars }) => (
                <div key={d} className="rounded-md border border-line bg-panel-2 p-2.5">
                  <div className="flex justify-between font-medium text-ink"><span>{t(`simple.domains.${d}`)}</span><span className="tabular-nums">{n1(v)}</span></div>
                  <ul className="mt-1 text-[13px]">
                    {vars.map((k) => <li key={k} className="flex justify-between gap-2"><span>{name(config, k)}</span><span className="tabular-nums">{n1(run.variables[k]?.[month])} × {pc(weights.within[k])}</span></li>)}
                  </ul>
                </div>
              ))}
            </div>
          </Step>
          <Step n={3} title={t("simple.how.s3")}>
            <p>{t("simple.how.s3text")}</p>
            <ul className="rounded-md border border-line bg-panel-2 p-2.5 tabular-nums">
              {areas.map(({ d, v }) => (
                <li key={d} className="flex justify-between gap-2"><span>{t(`simple.domains.${d}`)}</span>
                  <span>{n1(v)} × {pc(weights.domain[d])} = {n1(v === null ? null : v * weights.domain[d])}</span></li>
              ))}
              <li className="mt-1 flex justify-between border-t border-line pt-1 font-semibold text-ink"><span>{t("simple.score")}</span><span data-testid="how-total">{n1(run.indices.TOTAL[month])}</span></li>
            </ul>
          </Step>
          <Step n={4} title={t("simple.how.s4")}>
            <ul className="grid gap-1.5 sm:grid-cols-3">
              {([["weak", 0, BANDS.fair - 1], ["fair", BANDS.fair, BANDS.good - 1], ["good", BANDS.good, 100]] as const).map(([k, a, b]) => (
                <li key={k} className="rounded-md border border-line p-2"><span className={cn("font-semibold", TONE[k])}><span style={{ color: BAND_COLOR[k] }} aria-hidden>● </span>{t(`simple.${k}`)}</span> <span className="tabular-nums">{a}–{b}</span>
                  <p className="text-[13px]">{t(`simple.how.band.${k}`)}</p></li>
              ))}
            </ul>
          </Step>
        </ol>
        <p className="mt-5 rounded-md border border-[#3a2f17] bg-[#1a160d] p-3 text-[#e7c27a]">{t("simple.how.limits")}</p>
      </div>
    </Dialog>
  );
}

export function ScorePanel({ run, ref0, month, busy, overrides, calm }: { run: SimResult | null; ref0: SimResult | null; month: number; busy: boolean; overrides?: Record<string, number>; calm?: number | null }) {
  const { t } = useI18n();
  const config = useApp((s) => s.config)!;
  const [how, setHow] = useState(false);
  const weights = useMemo(() => scoreWeights(config, overrides), [config, overrides]);
  const v = run?.indices.TOTAL[month] ?? null;
  const s = score(v), r = ref0?.indices.TOTAL[month] ?? null;
  const st = status(v);
  const next = st === "weak" ? "fair" : st === "fair" ? "good" : null;
  return (
    <section className="rounded-lg border border-line bg-panel p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{t("simple.score")}</h2>
        {busy && <Spinner />}
        <button onClick={() => setHow(true)} disabled={!run} data-testid="how-open" className="ml-auto flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[13px] text-accent-strong hover:bg-panel-2">
          <CircleHelp size={14} /> {t("simple.how.open")}
        </button>
      </div>
      <div className="mt-1 flex items-baseline gap-2" aria-live="polite" aria-atomic>
        <span className="text-5xl font-bold tabular-nums text-ink" data-testid="simple-score">{s ?? "–"}</span>
        <span className="text-base text-muted">{t("simple.outOf")}</span>
        {st && <span className={cn("text-lg font-semibold", TONE[st])}>{t(`simple.${st}`)}</span>}
      </div>
      {/* scale with the three bands and a marker at the current score */}
      <div className="relative mt-3 pb-5 pt-2" aria-hidden>
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
          <span style={{ width: `${BANDS.fair}%`, background: BAND_COLOR.weak }} /><span style={{ width: `${BANDS.good - BANDS.fair}%`, background: BAND_COLOR.fair }} /><span className="flex-1" style={{ background: BAND_COLOR.good }} />
        </div>
        {s !== null && <span className="absolute top-0.5 h-5.5 w-1.5 -translate-x-1/2 rounded-full border border-panel bg-white transition-[left] duration-300" style={{ left: `${s}%` }} />}
        {[BANDS.fair, BANDS.good].map((b) => <span key={b} className="absolute bottom-0 -translate-x-1/2 text-xs tabular-nums text-muted" style={{ left: `${b}%` }}>{b}</span>)}
        <span className="absolute bottom-0 left-0 text-xs text-muted">0</span><span className="absolute bottom-0 right-0 text-xs text-muted">100</span>
      </div>
      {s !== null && <p className="mt-1 text-[13px] text-ink-2">{next ? t("simple.toNext", { p: BANDS[next] - s, band: t(`simple.${next}`) }) : t("simple.topBand")}</p>}
      <p className="mt-1 text-[13px] text-ink-2" data-testid="simple-delta"><Delta v={v !== null && r !== null ? (v - r) * 100 : null} digits={1} /> <span>{t("simple.vsNoAction")}</span></p>
      {calm != null && v !== null && <p className="mt-0.5 text-[13px] text-ink-2" data-testid="simple-calm"><Delta v={(v - calm) * 100} digits={1} /> <span>{t("adverse.vsCalm")}</span></p>}
      {run && (
        <>
          <p className="mb-1.5 mt-3 text-[13px] text-muted">{t("simple.areasHint")}</p>
          <ul className="space-y-1.5">{DOMAINS.map((d) => <Area key={d} d={d} run={run} month={month} weights={weights} />)}</ul>
          {ref0 && <Changes run={run} noAction={ref0} month={Math.min(month, ref0.horizon)} weights={weights} />}
          <HowDialog open={how} onOpenChange={setHow} run={run} month={month} weights={weights} />
        </>
      )}
    </section>
  );
}
