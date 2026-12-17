"use client";

import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Sparkles, Sun, Snowflake, Leaf, Flower2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Weather } from "@/lib/school";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { DOMAINS, dots, monthToSeason, score, status, type Season } from "@/lib/simple";
import type { Recs } from "@/lib/useSimulation";
import type { SimResult } from "@/lib/types";
import { DOMAIN_COLOR } from "@/lib/format";
import { cn, Spinner } from "@/components/ui";

const TONE = { good: "text-[#7fd47f]", fair: "text-[#f0c070]", weak: "text-[#f09a9a]" } as const;

function Delta({ v }: { v: number | null }) {
  if (v === null) return null;
  const tone = v > 0 ? "text-[#7fd47f]" : v < 0 ? "text-[#f09a9a]" : "text-muted";
  return <span className={cn("tabular-nums", tone)}>{v > 0 ? "▲ +" : v < 0 ? "▼ " : "± "}{v}</span>;
}

export function ScorePanel({ run, ref, month, busy }: { run: SimResult | null; ref: SimResult | null; month: number; busy: boolean }) {
  const { t } = useI18n();
  const s = run ? score(run.indices.TOTAL[month]) : null;
  const r = ref ? score(ref.indices.TOTAL[month]) : null;
  const st = run ? status(run.indices.TOTAL[month]) : null;
  return (
    <section className="rounded-lg border border-line bg-panel p-3" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-semibold text-ink-2">{t("simple.score")}</h2>
        {busy && <Spinner />}
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-4xl font-bold tabular-nums text-ink" data-testid="simple-score">{s ?? "–"}</span>
        <span className="text-sm text-muted">{t("simple.outOf")}</span>
        {st && <span className={cn("text-sm", TONE[st])}>{t(`simple.${st}`)}</span>}
      </div>
      <div className="mt-0.5 text-xs text-muted" data-testid="simple-delta">
        <Delta v={s !== null && r !== null ? s - r : null} /> <span>{t("simple.vsNoAction")}</span>
      </div>
      <ul className="mt-3 grid grid-cols-1 gap-y-2">
        {DOMAINS.map((d) => {
          const v = run?.indices[d]?.[month] ?? null;
          const n = dots(v);
          return (
            <li key={d} className="flex items-center justify-between gap-2" title={t(`simple.domainHelp.${d}`)} data-testid={`simple-domain-${d}`}>
              <span className="truncate text-xs text-ink-2">{t(`simple.domains.${d}`)}</span>
              <span className="flex shrink-0 items-center gap-1" aria-label={`${score(v) ?? "–"} / 100`}>
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className="h-2 w-2 rounded-full" style={{ background: i < n ? DOMAIN_COLOR[d] : "var(--color-panel-3)" }} />
                ))}
                <span className="w-6 text-right text-[11px] tabular-nums text-muted">{score(v) ?? "–"}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Player({ month, horizon, playing, speed, onMonth, onPlaying, onSpeed }: {
  month: number; horizon: number; playing: boolean; speed: number;
  onMonth: (m: number) => void; onPlaying: (p: boolean) => void; onSpeed: (s: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-panel px-3 py-2">
      <button className="rounded p-1.5 text-ink-2 hover:bg-panel-3 hover:text-ink" onClick={() => { onPlaying(false); onMonth(0); }} aria-label={t("simple.restart")}>
        <RotateCcw size={15} />
      </button>
      <button
        className="rounded bg-accent p-1.5 text-white hover:bg-accent-strong"
        onClick={() => { if (!playing && month >= horizon) onMonth(0); onPlaying(!playing); }}
        aria-label={playing ? t("simple.pause") : t("simple.play")}
        data-testid="simple-play"
      >
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <span className="w-24 text-xs tabular-nums text-ink-2" data-testid="simple-month">{t("simple.month", { m: month, n: horizon })}</span>
      <input
        type="range" min={0} max={horizon} step={1} value={month}
        onChange={(e) => { onPlaying(false); onMonth(Number(e.target.value)); }}
        aria-label={t("simple.month", { m: month, n: horizon })}
        className="min-w-24 flex-1 accent-[var(--color-accent)]"
      />
      <div className="flex items-center gap-0.5 rounded-md border border-line p-0.5" role="group" aria-label={t("simple.speed")}>
        {[1, 2, 4].map((s) => (
          <button key={s} onClick={() => onSpeed(s)} aria-pressed={speed === s}
            className={cn("rounded px-1.5 py-0.5 text-[11px] tabular-nums", speed === s ? "bg-panel-3 text-ink" : "text-muted hover:text-ink")}>
            {s}x
          </button>
        ))}
      </div>
    </div>
  );
}

function Explain({ recs, run, ref0, horizon }: { recs: Recs; run: SimResult | null; ref0: SimResult | null; horizon: number }) {
  const { t, lang } = useI18n();
  const [enabled, setEnabled] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void api.get<{ configured: boolean }>("/ai/status").then((r) => setEnabled(r.configured)).catch(() => setEnabled(false)); }, []);
  if (!enabled || !run) return null;
  const go = async () => {
    setBusy(true);
    const N = run.horizon;
    const summary: Record<string, number | string | null> = {
      months: horizon, score_end: score(run.indices.TOTAL[N]), score_without_actions: ref0 ? score(ref0.indices.TOTAL[N]) : null,
      weakest_area: recs.weakest_domain,
      ...Object.fromEntries(["ENV", "SOC", "ORG", "SUP"].map((d) => [`area_${d}`, score(run.indices[d]?.[N])])),
      ...Object.fromEntries(recs.items.slice(0, 3).map((i, n) => [`suggestion_${n + 1}`, `${i.key} +${Math.round(i.total_gain * 1000) / 10} points, ${Math.round(i.hours_per_month)} h/month`])),
    };
    try {
      setText((await api.post<{ text: string }>("/ai/explain", { summary, lang })).text);
    } catch (e) {
      setText(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-3 border-t border-line pt-2">
      <button onClick={() => void go()} disabled={busy} className="flex items-center gap-1 text-xs text-accent hover:underline" data-testid="ai-explain">
        <Sparkles size={13} /> {t("school.explain")} {busy && <Spinner />}
      </button>
      <p className="mt-0.5 text-[11px] text-muted">{t("school.explainNote")}</p>
      {text && <p className="mt-1.5 whitespace-pre-line text-[13px] text-ink-2">{text}</p>}
    </div>
  );
}

export function Recommendations({ recs, horizon, run, ref0 }: { recs: Recs | null; horizon: number; run: SimResult | null; ref0: SimResult | null }) {
  const { t, pick } = useI18n();
  const config = useApp((s) => s.config)!;
  const name = (k: string) => pick(config.interventions.find((i) => i.key === k)?.labels, k);
  return (
    <section className="rounded-lg border border-line bg-panel p-3" data-testid="simple-recs">
      <h2 className="text-[13px] font-semibold text-ink">{t("simple.recommendations")}</h2>
      <p className="mt-0.5 text-xs text-muted">{t("simple.recsHelp")}</p>
      {!recs ? <div className="mt-2"><Spinner /></div> : (
        <>
          <p className="mt-2 text-xs text-[#f0c070]">{t("simple.weakest", { name: t(`simple.domains.${recs.weakest_domain}`) })}</p>
          <ol className="mt-2 space-y-1.5">
            {recs.items.slice(0, 3).map((i, n) => {
              const gain = Math.round(i.total_gain * 1000) / 10;
              return (
                <li key={i.key} className="flex gap-2 text-[13px] text-ink-2">
                  <span className="tabular-nums text-muted">{n + 1}.</span>
                  <span>
                    {i.hours_per_month > 0
                      ? t("simple.recLine", { name: name(i.key), gain: `${gain >= 0 ? "+" : ""}${gain}`, n: horizon, h: Math.round(i.hours_per_month) })
                      : `${name(i.key)}: ${i.total_gain === 0 ? t("simple.already") : t("simple.noGain")}`}
                  </span>
                </li>
              );
            })}
          </ol>
          <Explain recs={recs} run={run} ref0={ref0} horizon={horizon} />
        </>
      )}
    </section>
  );
}

const SEASON_ICON: Record<Season, typeof Sun> = { winter: Snowflake, spring: Flower2, summer: Sun, autumn: Leaf };

export function EnvironmentCard({ run, month, weather, eSource }: { run: SimResult | null; month: number; weather: Weather | null; eSource: string | null }) {
  const { t } = useI18n();
  const config = useApp((s) => s.config)!;
  const season = monthToSeason(config.time.calendar_start_month, month);
  const Icon = SEASON_ICON[season];
  const e = run?.variables.E?.[month] ?? null;
  return (
    <section className="rounded-lg border border-line bg-panel p-3" data-testid="simple-env">
      <h2 className="text-[13px] font-semibold text-ink">{t("simple.environment")}</h2>
      <div className="mt-2 flex items-center gap-3 text-sm text-ink-2">
        <Icon size={18} className="text-[#f0c070]" />
        <span>{t(`simple.season.${season}`)}</span>
      </div>
      <div className="mt-2 flex items-baseline justify-between text-xs">
        <span className="text-ink-2" title={t("simple.vars.E")}>{t("simple.comfort")}</span>
        <span className="tabular-nums text-ink">{score(e) ?? "–"} / 100</span>
      </div>
      <div className="mt-0.5 text-[11px] text-muted">
        {eSource?.startsWith("tahmini") ? t("school.comfortEstimated") : eSource && eSource !== "varsayılan" ? `${t(`school.source.${eSource.split(":")[0]}`)}` : t("simple.sourceDefault")}
      </div>
      {weather && (
        <div className="mt-2 space-y-0.5 border-t border-line pt-2 text-xs text-ink-2" data-testid="weather">
          <div className="flex justify-between"><span>{t("school.temp")}</span><span className="tabular-nums text-ink">{weather.temperature ?? "–"} °C</span></div>
          <div className="flex justify-between"><span>{t("school.humidity")}</span><span className="tabular-nums text-ink">{weather.humidity ?? "–"} %</span></div>
          <div className="flex justify-between"><span>{t("school.air")}</span>
            <span className={cn("tabular-nums", (weather.pm2_5 ?? 0) > 25 ? "text-[#f0c070]" : "text-ink")}>{weather.pm2_5 ?? "–"} µg/m³</span></div>
          <div className="text-[11px] text-muted">{t("school.weatherSource", { time: weather.time ?? "" })}</div>
        </div>
      )}
    </section>
  );
}
