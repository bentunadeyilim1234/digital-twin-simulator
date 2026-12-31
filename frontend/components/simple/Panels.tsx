"use client";

import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Sparkles, Sun, Snowflake, Leaf, Flower2 } from "lucide-react";
import { api } from "@/lib/api";
import type { Weather } from "@/lib/school";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { DOMAINS, monthToSeason, score, type Season } from "@/lib/simple";
import type { Recs } from "@/lib/useSimulation";
import type { SimResult } from "@/lib/types";
import { cn, Spinner } from "@/components/ui";
import { Delta, ScoreBar, StatusWord } from "./Score";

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
            className={cn("rounded px-1.5 py-0.5 text-xs tabular-nums", speed === s ? "bg-panel-3 text-ink" : "text-muted hover:text-ink")}>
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
      <p className="mt-0.5 text-xs text-muted">{t("school.explainNote")}</p>
      {text && <p className="mt-1.5 whitespace-pre-line text-[13px] text-ink-2">{text}</p>}
    </div>
  );
}

export function Recommendations({ recs, horizon, run, ref0 }: { recs: Recs | null; horizon: number; run: SimResult | null; ref0: SimResult | null }) {
  const { t, lang } = useI18n();
  return (
    <section className="rounded-lg border border-line bg-panel p-3" data-testid="simple-recs">
      <h2 className="text-sm font-semibold text-ink">{t("simple.recommendations")}</h2>
      <p className="mt-0.5 text-[13px] text-muted">{t("simple.recsHelp")}</p>
      {!recs ? <div className="mt-2"><Spinner /></div> : (
        <>
          <p className="mt-2 text-sm text-[#f0c070]">{t("simple.weakest", { name: t(`simple.domains.${recs.weakest_domain}`) })}</p>
          <ol className="mt-2 space-y-2">
            {recs.items.slice(0, 3).map((i, n) => (
              <li key={i.key} className="flex gap-2.5 rounded-md border border-line bg-panel-2 p-2.5">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-panel-3 text-[13px] font-semibold text-ink">{n + 1}</span>
                <div className="min-w-0 flex-1 text-[13px] text-ink-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                    <b className="font-medium text-ink">{t(`simple.actionNames.${i.key}`)}</b>
                    <span>{i.total_gain === 0 ? t("simple.already") : <><Delta v={i.total_gain * 100} digits={1} /> <span className="text-muted">{t("simple.recIn", { n: horizon })}</span></>}</span>
                  </div>
                  <p>{i.hours_per_month > 0
                    ? `${t("simple.hoursPerMonth", { h: Math.round(i.hours_per_month) })} · ${t("simple.perHundred", { g: (i.gain_per_100h * 100).toLocaleString(lang, { maximumFractionDigits: 2 }) })}`
                    : t("simple.noHours")}</p>
                  <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                    {DOMAINS.filter((d) => Math.abs(i.domain_gain[d] ?? 0) >= 0.0005).map((d) => (
                      <li key={d}>{t(`simple.domains.${d}`)} <Delta v={i.domain_gain[d] * 100} digits={1} /></li>
                    ))}
                  </ul>
                </div>
              </li>
            ))}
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
        <span className="flex items-baseline gap-2"><StatusWord v={e} /><span className="tabular-nums text-ink">{score(e) ?? "–"} / 100</span></span>
      </div>
      <ScoreBar v={e} className="mt-1" />
      <div className="mt-0.5 text-xs text-muted">
        {eSource?.startsWith("tahmini") ? t("school.comfortEstimated") : eSource && eSource !== "varsayılan" ? `${t(`school.source.${eSource.split(":")[0]}`)}` : t("simple.sourceDefault")}
      </div>
      {weather && (
        <div className="mt-2 space-y-0.5 border-t border-line pt-2 text-xs text-ink-2" data-testid="weather">
          <div className="flex justify-between"><span>{t("school.temp")}</span><span className="tabular-nums text-ink">{weather.temperature ?? "–"} °C</span></div>
          <div className="flex justify-between"><span>{t("school.humidity")}</span><span className="tabular-nums text-ink">{weather.humidity ?? "–"} %</span></div>
          <div className="flex justify-between"><span>{t("school.air")}</span>
            <span className={cn("tabular-nums", (weather.pm2_5 ?? 0) > 25 ? "text-[#f0c070]" : "text-ink")}>{weather.pm2_5 ?? "–"} µg/m³</span></div>
          <div className="text-xs text-muted">{t("school.weatherSource", { time: weather.time ?? "" })}</div>
        </div>
      )}
    </section>
  );
}
