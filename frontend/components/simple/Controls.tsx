"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { ACTION_LEVELS, DOMAINS, HORIZONS, nearestLevel, type Controls } from "@/lib/simple";
import { cn, Slider } from "@/components/ui";

const pctText = (v: number) => `${Math.round(v * 100)}`;

function Row({ label, help, value, onChange, testid }: { label: string; help?: string; value: number; onChange: (v: number) => void; testid?: string }) {
  return (
    <div className="space-y-1" data-testid={testid}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-ink-2" title={help}>{label}</span>
        <span className="tabular-nums text-muted">{pctText(value)}</span>
      </div>
      <Slider value={value} onChange={onChange} label={label} />
    </div>
  );
}

export function ActionCards({ controls, onChange }: { controls: Controls; onChange: (c: Controls) => void }) {
  const { t, tl } = useI18n();
  const config = useApp((s) => s.config)!;
  const levels = tl("simple.levels");
  const cost = (p: string) => config.parameters.find((x) => x.id === p)?.value ?? 0;
  return (
    <div className="space-y-2">
      {config.interventions.map((iv) => {
        const v = controls.actions[iv.key] ?? 0;
        const sel = nearestLevel(v);
        return (
          <div key={iv.key} className="rounded-md border border-line bg-panel-2 p-2.5" data-testid={`action-${iv.key}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-medium text-ink">{t(`simple.actionNames.${iv.key}`)}</div>
                <div className="text-xs text-muted">{t(`simple.actionHelp.${iv.key}`)}</div>
              </div>
              <span className="shrink-0 text-xs tabular-nums text-muted">{t("simple.hoursPerMonth", { h: Math.round(cost(iv.cost_param) * v) })}</span>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-1" role="radiogroup" aria-label={t(`simple.actionNames.${iv.key}`)}>
              {ACTION_LEVELS.map((lv, i) => (
                <button
                  key={lv}
                  role="radio"
                  aria-checked={sel === i}
                  data-testid={`action-${iv.key}-${i}`}
                  onClick={() => onChange({ ...controls, actions: { ...controls.actions, [iv.key]: lv } })}
                  className={cn(
                    "rounded px-1 py-1 text-xs",
                    sel === i ? (i === 0 ? "bg-panel-3 text-ink" : "bg-accent text-white") : "text-ink-2 hover:bg-panel-3",
                  )}
                >
                  {levels[i]}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Fold({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-md border border-line">
      <button className="flex w-full items-center justify-between px-2.5 py-2 text-[13px] text-ink" onClick={() => setOpen(!open)} aria-expanded={open}>
        {title}
        <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="space-y-3 border-t border-line p-2.5">{children}</div>}
    </div>
  );
}

/** Free editing ("sandbox"): duration, outside conditions and the starting state. */
export function Sandbox({ controls, onChange }: { controls: Controls; onChange: (c: Controls) => void }) {
  const { t, pick } = useI18n();
  const config = useApp((s) => s.config)!;
  const vars = config.variables.filter((v) => v.role === "state" || v.role === "context");
  return (
    <div className="space-y-2">
      <div>
        <div className="mb-1 text-xs text-ink-2">{t("simple.horizon")}</div>
        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label={t("simple.horizon")}>
          {HORIZONS.map((h) => (
            <button
              key={h}
              role="radio"
              aria-checked={controls.horizon === h}
              data-testid={`horizon-${h}`}
              onClick={() => onChange({ ...controls, horizon: h })}
              className={cn("rounded border border-line px-1 py-1 text-xs", controls.horizon === h ? "bg-accent text-white" : "text-ink-2 hover:bg-panel-3")}
            >
              {t("simple.months", { n: h })}
            </button>
          ))}
        </div>
      </div>
      <Fold title={t("simple.conditions")}>
        {config.external_conditions.map((e) => (
          <Row
            key={e.key}
            testid={`ext-${e.key}`}
            label={pick(e.labels, e.key)}
            help={pick(e.description)}
            value={controls.external[e.key] ?? e.default}
            onChange={(v) => onChange({ ...controls, external: { ...controls.external, [e.key]: v } })}
          />
        ))}
      </Fold>
      {DOMAINS.map((d) => (
        <Fold key={d} title={`${t("simple.startState")} · ${t(`simple.domains.${d}`)}`}>
          {vars.filter((v) => v.domain === d).map((v) => (
            <Row
              key={v.symbol}
              testid={`init-${v.symbol}`}
              label={t(`simple.names.${v.symbol}`)}
              help={`${t(`simple.vars.${v.symbol}`)} (${v.symbol})`}
              value={controls.initial[v.symbol] ?? v.initial}
              onChange={(x) => onChange({ ...controls, initial: { ...controls.initial, [v.symbol]: x } })}
            />
          ))}
        </Fold>
      ))}
    </div>
  );
}
