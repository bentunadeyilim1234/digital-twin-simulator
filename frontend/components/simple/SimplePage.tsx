"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CircleHelp, Settings2, TriangleAlert, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { scenarioName, useApp } from "@/lib/store";
import { api } from "@/lib/api";
import { BAND_COLOR, BANDS, controlsFromScenario, levelColor, monthToSeason, scenarioFromControls, score, type Controls } from "@/lib/simple";
import { useSimulation } from "@/lib/useSimulation";
import { hazeFromPm, roomsPerWing, useActiveSchool } from "@/lib/school";
import { ZONES, zoneById, zoneIndicators, zoneLevel, type ZoneId } from "@/lib/zones";
import type { Scenario } from "@/lib/types";
import type { Pin } from "@/components/world/SchoolWorld";
import { LangSwitch } from "@/components/shell/AppShell";
import { Button, cn, ErrorBox, Toast } from "@/components/ui";
import { ActionCards, Sandbox } from "./Controls";
import { AdverseEffects, AdversePanel } from "./Adverse";
import { ImpactMap } from "./ImpactMap";
import { Tour } from "./Tour";
import { DataPanel } from "./DataPanel";
import { SchoolPicker } from "./SchoolPicker";
import { EnvironmentCard, Player, Recommendations } from "./Panels";
import { IndicatorRow, ScoreBar, ScorePanel, StatusWord } from "./Score";
import { useWorldQuality } from "@/components/world/quality";

const TOUR_KEY = "ssrdt-tour";
const SchoolWorld = dynamic(() => import("@/components/world/SchoolWorld"), { ssr: false });

function ZoneCard({ zone, run, month, onClose }: { zone: ZoneId; run: NonNullable<ReturnType<typeof useSimulation>["run"]>; month: number; onClose: () => void }) {
  const { t } = useI18n();
  const z = zoneById(zone);
  const v = zoneLevel(run, z, month);
  return (
    <div className="absolute left-3 top-3 z-10 max-h-[calc(100%-1.5rem)] w-80 max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-lg border border-line bg-panel/95 p-3 shadow-xl backdrop-blur" data-testid="zone-card">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-base font-semibold text-ink">{t(`twin.zones.${zone}`)}</h3>
        <button onClick={onClose} aria-label={t("simple.close")} className="rounded p-1 text-muted hover:text-ink"><X size={16} /></button>
      </div>
      <p className="flex items-baseline gap-2"><b className="text-2xl tabular-nums text-ink">{score(v) ?? "–"}</b><span className="text-[13px] text-muted">{t("simple.outOf")}</span><StatusWord v={v} /></p>
      <ScoreBar v={v} className="mt-1" />
      <p className="mt-2 text-[13px] text-muted">{t("simple.zoneRule", { n: z.indicators.length })}</p>
      <ul className="mt-1.5 space-y-0.5">
        {zoneIndicators(run, z, month).map(({ key, value }) => <IndicatorRow key={key} sym={key} value={value} start={run.variables[key]?.[0] ?? null} />)}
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
  const [showPins, setShowPins] = useState(true);
  const [view, setView] = useState<"school" | "map">("school");
  const [tour, setTour] = useState(false);
  const [invite, setInvite] = useState(false);
  const { webgl, hd, setHd } = useWorldQuality();
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    // Adverse events stay on while the visitor tries other scenarios against them.
    if (base) setControls((old) => ({ ...controlsFromScenario(base), ...(old && { adverse: old.adverse }) }));
    setMonth(0);
    setPlaying(false);
  }, [baseKey]); // eslint-disable-line react-hooks/exhaustive-deps -- reset on another scenario or school data, not on list refresh

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("tur")) setTour(true);
    else try { setInvite(!window.localStorage.getItem(TOUR_KEY)); } catch { /* storage unavailable: no invitation */ }
  }, []);
  const seen = useCallback(() => {
    setInvite(false);
    setTour(false);
    try { window.localStorage.setItem(TOUR_KEY, "1"); } catch { /* ignore */ }
  }, []);

  const { run, ref, recs, adverse, error, busy } = useSimulation(base, controls);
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
  const pins = useMemo(
    () => Object.fromEntries(ZONES.map((z) => [z.id, { label: t(`twin.zones.${z.id}`), score: score(run ? zoneLevel(run, z, m) : null) }])) as Record<ZoneId, Pin>,
    [run, m, t],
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

  const setAdverse = (ids: string[]) => controls && setControls({ ...controls, adverse: ids });
  const toggleAdverse = (id: string) => controls && setAdverse(controls.adverse.includes(id) ? controls.adverse.filter((x) => x !== id) : [...controls.adverse, id]);

  return (
    <div className="min-h-screen bg-plane">
      {tour && controls && <Tour onClose={seen} />}
      <header className="sticky top-0 z-20 border-b border-line bg-plane/95 backdrop-blur">
        <div className="flex h-12 items-center gap-3 px-4">
          <div className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[#13294a] text-xs font-bold text-[#9ec5f4]" aria-hidden>DT</div>
          <h1 className="hidden min-w-0 truncate text-sm font-semibold text-ink md:block">{t("simple.title")}</h1>
          <div className="flex min-w-0 flex-1 items-center gap-1.5" data-tour="school">
            <SchoolPicker school={active.school} onPick={active.setId} />
            <DataPanel key={active.school?.id ?? "none"} school={active.school} sources={active.scenario?.sources ?? null} onChange={() => void active.reload()} />
          </div>
          <button onClick={() => { setTour(true); setView("school"); }} data-testid="tour-open" className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-ink-2 hover:text-ink">
            <CircleHelp size={13} /> <span className="hidden sm:inline">{t("tour.open")}</span>
          </button>
          <Link href="/kilavuz" data-testid="guide-link" className="hidden text-xs text-ink-2 underline hover:text-ink md:block">{t("guide.link")}</Link>
          <LangSwitch />
          <Link href="/overview" data-testid="to-advanced" data-tour="advanced" className="flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-ink-2 hover:text-ink">
            <Settings2 size={13} /> <span className="hidden sm:inline">{t("simple.toAdvanced")}</span>
          </Link>
        </div>
        <div className="flex items-center gap-2 border-t border-[#3a2f17] bg-[#1a160d] px-4 py-1 text-xs text-[#e7c27a]" data-testid="synthetic-banner">
          <TriangleAlert size={13} className="shrink-0" />
          <span className="line-clamp-2" title={t("simple.notice")}>{active.school ? t("simple.noticeSchool") : t("simple.notice")}</span>
          <Link href="/kvkk" className="ml-auto shrink-0 underline" data-testid="kvkk-link">KVKK</Link>
        </div>
      </header>

      {invite && !tour && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-[#13294a] px-4 py-2 text-sm text-ink" data-testid="tour-invite">
          <span className="mr-auto">{t("tour.invite")}</span>
          <Button variant="primary" onClick={() => setTour(true)}>{t("tour.start")}</Button>
          <Link href="/kilavuz" className="rounded-md border border-line-strong px-2.5 py-1 text-[13px]">{t("tour.guide")}</Link>
          <button onClick={seen} aria-label={t("tour.close")} className="rounded p-1 text-ink-2 hover:text-ink"><X size={16} /></button>
        </div>
      )}

      <main className="grid gap-3 p-3 lg:grid-cols-[minmax(0,1fr)_380px] lg:p-4">
        <div className="contents min-w-0 lg:block lg:space-y-3">
          <div className={cn("relative order-1 overflow-hidden rounded-lg border border-line bg-[#9fc3e0]", view === "school" && "h-[52vh] min-h-[320px] lg:h-[62vh]")}>
            {view === "map" && controls ? (
              <ImpactMap data={adverse} month={m} active={controls.adverse} onToggle={toggleAdverse} />
            ) : webgl ? (
              <SchoolWorld pins={showPins ? pins : undefined} hd={hd} sign={active.school?.name.toLocaleUpperCase("tr")} tints={tints} season={season} selected={zone} onSelect={setZone}
                haze={hazeFromPm(active.school?.weather?.pm2_5)} precip={active.school?.weather?.precip_kind ?? null}
                classroomsPerWing={roomsPerWing(active.school?.classrooms)} />
            ) : (
              <div className="grid h-full place-items-center p-6 text-center text-sm text-[#13294a]">{t("simple.noWebgl")}</div>
            )}
            <div className="absolute right-3 top-3 z-10 flex gap-0.5 rounded-md border border-white/20 bg-black/65 p-0.5 text-[13px]" role="group" aria-label={t("adverse.view")} data-tour="map">
              {(["school", "map"] as const).map((k) => (
                <button key={k} aria-pressed={view === k} onClick={() => setView(k)} data-testid={`view-${k}`} className={cn("rounded px-2.5 py-1", view === k ? "bg-accent text-white" : "text-white/85")}>{t(`adverse.views.${k}`)}</button>
              ))}
            </div>
            {view === "school" && zone && run && <ZoneCard zone={zone} run={run} month={m} onClose={() => setZone(null)} />}
            {webgl && view === "school" && (
              <div className="pointer-events-none absolute inset-x-3 bottom-2 z-10 flex flex-wrap items-end justify-between gap-2 text-[13px] text-white">
                <div className="rounded-md bg-black/65 px-2.5 py-1.5" data-testid="legend">
                  <ul className="flex flex-wrap gap-x-3" aria-label={t("simple.legend")}>
                    {([["weak", `0–${BANDS.fair - 1}`], ["fair", `${BANDS.fair}–${BANDS.good - 1}`], ["good", `${BANDS.good}–100`]] as const).map(([k, r]) => (
                      <li key={k} className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full" style={{ background: BAND_COLOR[k] }} aria-hidden />{t(`simple.${k}`)} <span className="tabular-nums text-white/75">{r}</span></li>
                    ))}
                  </ul>
                  {!zone && <p className="mt-0.5 hidden text-white/85 sm:block">{t("simple.clickZone")}</p>}
                </div>
                <div className="pointer-events-auto flex gap-1">
                  {([["simple.labels", showPins, setShowPins], ["simple.hd", hd, setHd]] as const).map(([k, on, set]) => (
                    <button key={k} aria-pressed={on} onClick={() => set(!on)} className={cn("rounded-md border px-2 py-1.5", on ? "border-white/50 bg-accent" : "border-white/20 bg-black/65 text-white/85")}>{t(k)}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="order-2" data-tour="play"><Player month={m} horizon={horizon} playing={playing} speed={speed} onMonth={setMonth} onPlaying={setPlaying} onSpeed={setSpeed} /></div>
          <div className="order-6"><AdverseEffects data={adverse} /></div>
          <div className="order-8 grid gap-3 md:grid-cols-[minmax(0,1fr)_240px]">
            <div data-tour="recs"><Recommendations recs={recs} horizon={horizon} run={run} ref0={ref} /></div>
            <EnvironmentCard run={run} month={m} weather={active.school?.weather ?? null} eSource={active.scenario?.sources.E ?? null} />
          </div>
        </div>

        <aside className="contents min-w-0 lg:sticky lg:top-[92px] lg:block lg:max-h-[calc(100vh-108px)] lg:space-y-3 lg:self-start lg:overflow-y-auto lg:pr-1">
          {error ? <div className="order-1"><ErrorBox error={error instanceof Error ? error.message : String(error)} /></div> : null}
          <div className="order-3" data-tour="score"><ScorePanel run={run} ref0={ref} month={m} busy={busy} overrides={base?.parameter_overrides}
            calm={adverse?.active.length ? adverse.calm.TOTAL[Math.min(m, adverse.horizon)] : null} /></div>
          <section className="order-4 rounded-lg border border-line bg-panel p-3" data-tour="presets">
            <h2 className="text-sm font-semibold text-ink">{t("simple.presets")}</h2>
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
              <section className="order-5 rounded-lg border border-line bg-panel p-3" data-tour="adverse">
                <h2 className="text-sm font-semibold text-ink">{t("adverse.title")}</h2>
                <p className="mb-2 text-[13px] text-muted">{t("adverse.help")}</p>
                <AdversePanel active={controls.adverse} onChange={setAdverse} />
                {controls.adverse.length > 0 && view !== "map" && <Button variant="outline" className="mt-2 w-full" onClick={() => { setView("map"); window.scrollTo({ top: 0 }); }} data-testid="open-map">{t("adverse.openMap")}</Button>}
              </section>
              <section className="order-5 rounded-lg border border-line bg-panel p-3" data-tour="actions">
                <h2 className="text-sm font-semibold text-ink">{t("simple.actions")}</h2>
                <p className="mb-2 text-[13px] text-muted">{t("simple.actionsHelp")}</p>
                <ActionCards controls={controls} onChange={setControls} />
              </section>
              <section className="order-7 rounded-lg border border-line bg-panel p-3" data-tour="sandbox">
                <h2 className="text-sm font-semibold text-ink">{t("simple.sandbox")}</h2>
                <p className="mb-2 text-[13px] text-muted">{t("simple.sandboxHelp")}</p>
                <Sandbox controls={controls} onChange={setControls} />
              </section>
              <div className="order-7 flex gap-2">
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
