"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Settings2, TriangleAlert, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { scenarioName, useApp } from "@/lib/store";
import { api } from "@/lib/api";
import { controlsFromScenario, levelColor, monthToSeason, scenarioFromControls, score, type Controls } from "@/lib/simple";
import { useSimulation } from "@/lib/useSimulation";
import { hazeFromPm, roomsPerWing, useActiveSchool } from "@/lib/school";
import { ZONES, zoneById, zoneIndicators, zoneLevel, type ZoneId } from "@/lib/zones";
import type { Scenario } from "@/lib/types";
import { LangSwitch } from "@/components/shell/AppShell";
import { Button, cn, ErrorBox, Toast } from "@/components/ui";
import { ActionCards, GodHand } from "./Controls";
import { DataPanel } from "./DataPanel";
import { SchoolPicker } from "./SchoolPicker";
import { EnvironmentCard, Player, Recommendations, ScorePanel } from "./Panels";

const SchoolWorld = dynamic(() => import("./SchoolWorld"), { ssr: false });

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function ZoneCard({ zone, run, month, onClose }: { zone: ZoneId; run: NonNullable<ReturnType<typeof useSimulation>["run"]>; month: number; onClose: () => void }) {
  const { t } = useI18n();
  const z = zoneById(zone);
  return (
    <div className="absolute left-3 top-3 z-10 w-72 max-w-[calc(100%-1.5rem)] rounded-lg border border-line bg-panel/95 p-3 shadow-xl backdrop-blur" data-testid="zone-card">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-ink">{t(`twin.zones.${zone}`)} · {score(zoneLevel(run, z, month)) ?? "–"}/100</h3>
        <button onClick={onClose} aria-label={t("simple.close")} className="rounded p-0.5 text-muted hover:text-ink"><X size={14} /></button>
      </div>
      <div className="mt-2 text-[11px] uppercase tracking-wide text-muted">{t("simple.zoneVars")}</div>
      <ul className="mt-1 space-y-1.5">
        {zoneIndicators(run, z, month).map(({ key, value }) => (
          <li key={key} className="text-xs">
            <div className="flex justify-between gap-2 text-ink-2"><span>{t(`simple.vars.${key}`)}</span><span className="tabular-nums text-ink">{score(value) ?? "–"}</span></div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SimplePage() {
  const { t, lang } = useI18n();
  const { config, scenarios, refreshScenarios } = useApp();
  const baseline = scenarios.find((s) => s.is_baseline) ?? scenarios[0] ?? null;
  const presets = scenarios.filter((s) => s.template_id);
  const [baseId, setBaseId] = useState<string | null>(null);
  const active = useActiveSchool();
  const picked: Scenario | null = scenarios.find((s) => s.id === baseId) ?? baseline;
  // With a school chosen, its values (or marked defaults) are the starting state of every scenario.
  const schoolInit = active.scenario?.scenario.initial_state;
  const base = useMemo<Scenario | null>(
    () => (picked && schoolInit ? { ...picked, initial_state: { ...schoolInit } } : picked),
    [picked, schoolInit],
  );
  const baseKey = base ? `${base.id}|${JSON.stringify(base.initial_state)}` : "";
  const [controls, setControls] = useState<Controls | null>(null);
  const [month, setMonth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [zone, setZone] = useState<ZoneId | null>(null);
  const [webgl, setWebgl] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => setWebgl(hasWebGL()), []);
  useEffect(() => {
    if (base) setControls(controlsFromScenario(base));
    setMonth(0);
    setPlaying(false);
  }, [baseKey]); // eslint-disable-line react-hooks/exhaustive-deps -- reset on another scenario or school data, not on list refresh

  const { run, ref, recs, error, busy } = useSimulation(base, controls);
  const horizon = run?.horizon ?? controls?.horizon ?? 12;
  const m = Math.min(month, horizon);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setMonth((x) => {
        if (x >= horizon) { setPlaying(false); return x; }
        return x + 1;
      });
    }, 800 / speed);
    return () => clearInterval(id);
  }, [playing, speed, horizon]);

  const tints = useMemo(
    () => Object.fromEntries(ZONES.map((z) => [z.id, levelColor(run ? zoneLevel(run, z, m) : null)])) as Record<ZoneId, string>,
    [run, m],
  );

  if (!config) return null;
  const season = monthToSeason(config.time.calendar_start_month, m);

  const save = async () => {
    if (!base || !controls) return;
    const sc = scenarioFromControls(base, controls);
    const name = `${scenarioName(base, lang)} · ${new Date().toLocaleString(lang)}`;
    try {
      await api.post("/scenarios", { scenario: { ...sc, is_baseline: false, template_id: null }, name });
      await refreshScenarios();
      setToast(t("simple.saved"));
    } catch (e) {
      setToast(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="min-h-screen bg-plane">
      <header className="sticky top-0 z-20 border-b border-line bg-plane/95 backdrop-blur">
        <div className="flex h-12 items-center gap-3 px-4">
          <div className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[#13294a] text-[11px] font-bold text-[#9ec5f4]" aria-hidden>DT</div>
          <h1 className="hidden min-w-0 truncate text-sm font-semibold text-ink md:block">{t("simple.title")}</h1>
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <SchoolPicker school={active.school} onPick={active.setId} />
            <DataPanel key={active.school?.id ?? "none"} school={active.school} sources={active.scenario?.sources ?? null} onChange={() => void active.reload()} />
          </div>
          <LangSwitch />
          <Link href="/overview" data-testid="to-advanced" className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-ink-2 hover:text-ink">
            <Settings2 size={13} /> <span className="hidden sm:inline">{t("simple.toAdvanced")}</span>
          </Link>
        </div>
        <div className="flex items-center gap-2 border-t border-[#3a2f17] bg-[#1a160d] px-4 py-1 text-[11px] text-[#e7c27a]" data-testid="synthetic-banner">
          <TriangleAlert size={13} className="shrink-0" />
          <span className="line-clamp-2" title={t("simple.notice")}>{active.school ? t("simple.noticeSchool") : t("simple.notice")}</span>
          <Link href="/kvkk" className="ml-auto shrink-0 underline" data-testid="kvkk-link">KVKK</Link>
        </div>
      </header>

      <main className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_380px] lg:p-4">
        <div className="contents min-w-0 lg:block lg:space-y-3">
          <div className="relative order-1 h-[52vh] min-h-[320px] overflow-hidden rounded-lg border border-line bg-[#9fc3e0] lg:h-[62vh]">
            {webgl ? (
              <SchoolWorld tints={tints} season={season} selected={zone} onSelect={setZone}
                haze={hazeFromPm(active.school?.weather?.pm2_5)} precip={active.school?.weather?.precip_kind ?? null}
                classroomsPerWing={roomsPerWing(active.school?.classrooms)} />
            ) : (
              <div className="grid h-full place-items-center p-6 text-center text-sm text-[#13294a]">{t("simple.noWebgl")}</div>
            )}
            {zone && run && <ZoneCard zone={zone} run={run} month={m} onClose={() => setZone(null)} />}
            {!zone && webgl && <div className="pointer-events-none absolute bottom-2 left-3 rounded bg-black/40 px-2 py-0.5 text-[11px] text-white">{t("simple.clickZone")}</div>}
          </div>
          <div className="order-2"><Player month={m} horizon={horizon} playing={playing} speed={speed} onMonth={setMonth} onPlaying={setPlaying} onSpeed={setSpeed} /></div>
          <div className="order-7 grid gap-3 md:grid-cols-[minmax(0,1fr)_240px]">
            <Recommendations recs={recs} horizon={horizon} run={run} ref0={ref} />
            <EnvironmentCard run={run} month={m} weather={active.school?.weather ?? null} eSource={active.scenario?.sources.E ?? null} />
          </div>
        </div>

        <aside className="contents min-w-0 lg:sticky lg:top-[92px] lg:block lg:max-h-[calc(100vh-108px)] lg:space-y-3 lg:self-start lg:overflow-y-auto lg:pr-1">
          {error ? <div className="order-1"><ErrorBox error={error instanceof Error ? error.message : String(error)} /></div> : null}
          <div className="order-3"><ScorePanel run={run} ref={ref} month={m} busy={busy} /></div>
          <section className="order-4 rounded-lg border border-line bg-panel p-3">
            <h2 className="text-[13px] font-semibold text-ink">{t("simple.presets")}</h2>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {presets.map((s) => (
                <button
                  key={s.id}
                  data-testid={`preset-${s.template_id}`}
                  onClick={() => setBaseId(s.id)}
                  className={cn("rounded-full border px-2.5 py-1 text-xs", base?.id === s.id ? "border-accent bg-[#13294a] text-[#9ec5f4]" : "border-line text-ink-2 hover:text-ink")}
                >
                  {scenarioName(s, lang)}
                </button>
              ))}
            </div>
          </section>
          {controls && (
            <>
              <section className="order-5 rounded-lg border border-line bg-panel p-3">
                <h2 className="text-[13px] font-semibold text-ink">{t("simple.actions")}</h2>
                <p className="mb-2 text-xs text-muted">{t("simple.actionsHelp")}</p>
                <ActionCards controls={controls} onChange={setControls} />
              </section>
              <section className="order-6 rounded-lg border border-line bg-panel p-3">
                <h2 className="text-[13px] font-semibold text-ink">{t("simple.godHand")}</h2>
                <p className="mb-2 text-xs text-muted">{t("simple.godHandHelp")}</p>
                <GodHand controls={controls} onChange={setControls} />
              </section>
              <div className="order-6 flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => base && setControls(controlsFromScenario(base))} data-testid="simple-reset">{t("simple.reset")}</Button>
                <Button variant="primary" className="flex-1" onClick={() => void save()} data-testid="simple-save">{t("simple.saveScenario")}</Button>
              </div>
            </>
          )}
        </aside>
      </main>
      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}
