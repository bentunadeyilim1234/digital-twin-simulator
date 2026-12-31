"use client";

// The impact map: adverse events on the left, the damage they pass on through the model's relationships to the right.
import { useState, type KeyboardEvent } from "react";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { change, EVENT_POS, eventTargets, harm, links, MAP_H, MAP_W, NODE_POS, worst } from "@/lib/impact";
import type { AdverseResult } from "@/lib/types";

const W = 190, H = 56, RED = "#f07167", BLUE = "#6aa9e9";

function path([x1, y1]: [number, number], [x2, y2]: [number, number]): string {
  if (Math.abs(x1 - x2) < 10) { // same column: loop around the right side
    const s = y2 > y1 ? 1 : -1;
    return `M${x1 + 40},${y1 + (s * H) / 2} L${x2 + 40},${y2 - s * (H / 2 + 7)}`;
  }
  const right = x2 > x1, a = x1 + (right ? W / 2 : -W / 2), b = x2 + (right ? -W / 2 - 7 : W / 2 + 7), c = (b - a) / 2;
  return `M${a},${y1} C${a + c},${y1} ${b - c},${y2} ${b},${y2}`;
}

const onKey = (f: () => void) => (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); f(); } };

/** Name on one or two lines, so that long labels stay inside the box. */
function Label({ x, y, text, sub }: { x: number; y: number; text: string; sub?: string }) {
  const words = text.split(" ");
  const cut = text.length > 22 ? words.findIndex((_, i) => words.slice(0, i + 1).join(" ").length >= text.length / 2 - 2) + 1 : words.length;
  const lines = [words.slice(0, cut).join(" "), words.slice(cut).join(" "), sub].filter(Boolean) as string[];
  return (
    <text x={x} y={y - (lines.length - 1) * 8.5 + 5.5} textAnchor="middle" fontSize={15.5} fill="#fff">
      {lines.map((l, i) => <tspan key={i} x={x} dy={i ? 17 : 0} fontWeight={l === sub ? 700 : 400}>{l}</tspan>)}
    </text>
  );
}

export function ImpactMap({ data, month, active, onToggle }: { data: AdverseResult | null; month: number; active: string[]; onToggle: (id: string) => void }) {
  const { t, pick, lang } = useI18n();
  const config = useApp((s) => s.config)!;
  const spec = useApp((s) => s.meta)?.adverse;
  const [focus, setFocus] = useState<string | null>(null);
  if (!data || !spec) return null;
  const m = Math.min(month, data.horizon);
  const name = (id: string) => (id === "I" || id === "Q" || id === "mu" ? t(`simple.drivers.${id}`) : t(`simple.names.${id}`));
  const num = (v: number, d = 0) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toLocaleString(lang, { maximumFractionDigits: d })}`;
  const delta = (id: string) => {
    if (id === "I" || id === "Q" || id === "mu") return t(`adverse.unit.${id}`, { v: num(data.flows[id][m] ?? 0) });
    return t("adverse.unit.points", { v: num(change(data, id, m) * 100) });
  };
  const all = links(config, data, m);
  const shown = (from: string, to: string) => !focus || focus === from || focus === to;
  const top = worst(data, m);
  return (
    <div className="bg-plane" data-testid="impact-map">
      <div className="overflow-x-auto px-2 pb-2 pt-12">
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="mx-auto h-auto w-full min-w-[880px] md:min-w-0" role="group" aria-label={t("adverse.map")}>
          <defs>
            {[["r", RED], ["b", BLUE], ["g", "#39414c"]].map(([k, c]) => (
              <marker key={k} id={`im-${k}`} viewBox="0 0 8 8" refX="1" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L8,4L0,8z" fill={c} /></marker>
            ))}
          </defs>
          {all.map((l) => {
            const on = Math.abs(l.harm) >= 0.004, bad = l.harm > 0;
            return (
              <path key={l.id} data-testid={`link-${l.id}`} data-on={on} d={path(NODE_POS[l.from], NODE_POS[l.to])} fill="none" strokeLinecap="round" className="transition-all duration-500"
                stroke={!on ? "#39414c" : bad ? RED : BLUE} strokeWidth={on ? Math.min(7, 1.5 + Math.abs(l.harm) * 45) : 1} strokeDasharray={on && !bad ? "6 5" : undefined}
                opacity={!shown(l.from, l.to) ? 0.06 : on ? 0.8 : 0.45} markerEnd={`url(#im-${!on ? "g" : bad ? "r" : "b"})`} />
            );
          })}
          {spec.events.flatMap((e) => eventTargets(config, spec, e.id).map((to) => {
            const on = active.includes(e.id);
            return <path key={`${e.id}-${to}`} d={path(EVENT_POS[e.id], NODE_POS[to])} fill="none" stroke={on ? RED : "#39414c"} strokeWidth={on ? 3 : 1} opacity={!shown(e.id, to) ? 0.06 : on ? 0.9 : 0.45} markerEnd={`url(#im-${on ? "r" : "g"})`} />;
          }))}
          {spec.events.map((e) => {
            const [x, y] = EVENT_POS[e.id], on = active.includes(e.id);
            return (
              <g key={e.id} role="switch" aria-checked={on} aria-label={pick(e.labels)} tabIndex={0} className="cursor-pointer" data-testid={`map-event-${e.id}`} onClick={() => onToggle(e.id)} onKeyDown={onKey(() => onToggle(e.id))}>
                <rect x={x - W / 2} y={y - H / 2} width={W} height={H} rx={28} fill={on ? "#a13a32" : "#181d24"} stroke={on ? "#ffb4ac" : "#5b6675"} strokeWidth={on ? 2 : 1.2} strokeDasharray={on ? undefined : "5 4"} />
                <Label x={x} y={y} text={pick(e.labels)} />
              </g>
            );
          })}
          {Object.entries(NODE_POS).map(([id, [x, y]]) => {
            const h = harm(data, id, m), hit = Math.abs(h) >= 0.005;
            const fill = !hit ? "#1f252e" : h > 0 ? `color-mix(in srgb, #b3392f ${Math.min(100, 25 + h * 330)}%, #1f252e)` : "#1d4467";
            const toggle = () => setFocus(focus === id ? null : id);
            return (
              <g key={id} role="button" aria-pressed={focus === id} aria-label={`${name(id)} ${hit ? delta(id) : t("adverse.same")}`} tabIndex={0} className="cursor-pointer" data-testid={`map-node-${id}`} data-hit={hit} onClick={toggle} onKeyDown={onKey(toggle)}>
                <rect x={x - W / 2} y={y - H / 2} width={W} height={H} rx={8} fill={fill} stroke={focus === id ? "#fff" : hit && h > 0 ? RED : "#39414c"} strokeWidth={focus === id ? 2.5 : 1} className="transition-all duration-500" />
                <Label x={x} y={y} text={name(id)} sub={hit ? delta(id) : undefined} />
              </g>
            );
          })}
        </svg>
      </div>
      <div className="border-t border-line bg-panel px-3 py-1.5 text-[13px] text-ink-2">
        <p aria-live="polite" data-testid="map-summary" className="text-ink">
          {active.length === 0 ? t("adverse.mapEmpty") : m === 0 ? t("adverse.mapStart") : t("adverse.mapTop", { m, list: top.map((id) => `${name(id)} (${delta(id)})`).join(", ") })}
        </p>
        <ul className="flex flex-wrap gap-x-4 text-xs text-muted">
          <li><span style={{ color: RED }} aria-hidden>━▶</span> {t("adverse.legendHarm")}</li>
          <li><span style={{ color: BLUE }} aria-hidden>╍▶</span> {t("adverse.legendRelief")}</li>
          <li>{t("adverse.legendTap")}</li>
        </ul>
      </div>
    </div>
  );
}
