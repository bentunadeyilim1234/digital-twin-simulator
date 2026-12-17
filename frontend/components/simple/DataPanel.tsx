"use client";

import Link from "next/link";
import { useState } from "react";
import { Database } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { isRealSource, type School } from "@/lib/school";
import { score } from "@/lib/simple";
import { Badge, Button, cn, Dialog, Input, Slider } from "@/components/ui";

interface Proposal { variable: string; value: number; raw?: number | null; evidence: string }

const CONF_TONE = { "düşük": "bad", orta: "warm", "yüksek": "good" } as const;

function sourceKey(src: string | undefined): string {
  return (src ?? "varsayılan").split(":")[0];
}

function Editor({ school, sym, onDone }: { school: School; sym: string; onDone: (s: School) => void }) {
  const { t } = useI18n();
  const config = useApp((s) => s.config)!;
  const v = config.variables.find((x) => x.symbol === sym)!;
  const cur = school.values[sym]?.value ?? v.initial;
  const [raw, setRaw] = useState("");
  const [val, setVal] = useState(cur);
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    try {
      const body = raw.trim() ? { raw: Number(raw.replace(",", ".")) } : { value: val };
      onDone(await api.put<School>(`/schools/${school.id}/values/${sym}`, body));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="mt-2 space-y-2 rounded-md border border-line bg-panel-2 p-2">
      <p className="text-[11px] text-muted">{t("school.rawHint", { unit: v.measurement.unit, lo: v.measurement.lower, hi: v.measurement.upper })}</p>
      <div className="flex items-center gap-2">
        <Input className="w-24" value={raw} onChange={(e) => setRaw(e.target.value)} inputMode="decimal" aria-label={`${sym} raw`} data-testid={`raw-${sym}`} />
        <Slider value={val} onChange={setVal} disabled={!!raw.trim()} label={sym} />
        <span className="w-8 text-right text-xs tabular-nums text-ink">{score(val)}</span>
      </div>
      {err && <p className="text-xs text-[#f09a9a]">{err}</p>}
      <Button size="sm" variant="primary" onClick={() => void save()} data-testid={`save-${sym}`}>{t("school.save")}</Button>
    </div>
  );
}

function Documents({ school, onDone }: { school: School; onDone: (s: School) => void }) {
  const { t } = useI18n();
  const [file, setFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ proposals: Proposal[]; notes: string[] } | null>(null);
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState<string | null>(null);

  const read = async () => {
    if (!file) return;
    setBusy(true); setErr(null); setRes(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("consent", consent ? "true" : "");
    try {
      const r = await api.form<{ proposals: Proposal[]; notes: string[] }>(`/schools/${school.id}/documents`, fd);
      setRes(r);
      setKeep(Object.fromEntries(r.proposals.map((p) => [p.variable, true])));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    if (!res) return;
    onDone(await api.post<School>(`/schools/${school.id}/documents/confirm`, { items: res.proposals.filter((p) => keep[p.variable]) }));
    setRes(null); setFile(null);
  };
  return (
    <section className="space-y-2 rounded-md border border-line p-3" data-testid="doc-section">
      <h3 className="text-[13px] font-semibold text-ink">{t("school.docTitle")}</h3>
      <p className="text-xs text-muted">{t("school.docHelp")}</p>
      <input type="file" accept=".csv,.xlsx,.pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="block text-xs text-ink-2" data-testid="doc-file" />
      <label className="flex items-start gap-2 text-xs text-ink-2">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" data-testid="doc-consent" />
        <span>{t("school.consent")} <Link href="/kvkk" className="text-accent underline" target="_blank">{t("school.kvkkLink")}</Link></span>
      </label>
      <Button size="sm" variant="primary" disabled={!file || !consent || busy} onClick={() => void read()} data-testid="doc-read">{t("school.upload")}</Button>
      {err && <p role="alert" className="text-xs text-[#f09a9a]">{err}</p>}
      {res && (res.proposals.length === 0 ? (
        <p className="text-xs text-muted">{t("school.noProposals")} {res.notes.join(" ")}</p>
      ) : (
        <div className="space-y-1.5" data-testid="doc-proposals">
          <div className="text-xs text-ink-2">{t("school.proposals")}</div>
          {res.proposals.map((p) => (
            <label key={p.variable} className="flex items-start gap-2 text-xs">
              <input type="checkbox" checked={!!keep[p.variable]} onChange={(e) => setKeep({ ...keep, [p.variable]: e.target.checked })} className="mt-0.5" />
              <span className="text-ink">{t(`simple.vars.${p.variable}`)} → <b className="tabular-nums">{score(p.value)}</b></span>
              <span className="text-muted">“{p.evidence}”</span>
            </label>
          ))}
          <Button size="sm" variant="primary" onClick={() => void confirm()} data-testid="doc-confirm">{t("school.confirm")}</Button>
        </div>
      ))}
    </section>
  );
}

export function DataPanel({ school, sources, onChange }: { school: School | null; sources: Record<string, string> | null; onChange: () => void }) {
  const { t, pick } = useI18n();
  const config = useApp((s) => s.config)!;
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<string | null>(null);
  const [local, setLocal] = useState<School | null>(null);
  const s = local ?? school;
  if (!s) return null;
  const c = s.completeness;
  const done = (n: School) => { setLocal(n); setEdit(null); onChange(); };
  const recollect = async () => done(await api.post<School>(`/schools/${s.id}/collect`));
  const w = s.weather;

  return (
    <>
      <button onClick={() => { setLocal(null); setOpen(true); }} data-testid="data-badge"
        className="flex shrink-0 items-center gap-1 rounded-md border border-line px-2 py-1 text-xs text-ink-2 hover:text-ink" title={t("school.ruleNote")}>
        <Database size={13} />
        <span className="tabular-nums">{c.real}/{c.total}</span>
        <Badge tone={CONF_TONE[c.confidence]} className="hidden sm:inline-flex">{t(`school.conf.${c.confidence}`)}</Badge>
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={t("school.dataTitle", { name: s.name })} wide>
        <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1">
          <p className="text-sm text-ink" data-testid="data-summary">
            {t("school.summary", { real: c.real, total: c.total, est: c.estimated, def: c.default, conf: t(`school.conf.${c.confidence}`) })}
          </p>
          <p className="text-xs text-muted">{t("school.ruleNote")}</p>
          <div className="flex flex-wrap gap-3 text-xs text-ink-2">
            <span>{t("school.students")}: <b>{s.students ?? "–"}</b></span>
            <span>{t("school.teachers")}: <b>{s.teachers ?? "–"}</b></span>
            <span>{t("school.classrooms")}: <b>{s.classrooms ?? "–"}</b></span>
            {w && <span>{t("school.air")}: <b>{w.pm2_5 ?? "–"}</b></span>}
            <Button size="sm" variant="outline" onClick={() => void recollect()}>{t("school.collectAgain")}</Button>
          </div>
          <ul className="divide-y divide-line rounded-md border border-line" data-testid="data-rows">
            {config.variables.map((v) => {
              const val = s.values[v.symbol];
              const src = sourceKey(val?.source ?? sources?.[v.symbol]);
              return (
                <li key={v.symbol} className="px-3 py-2" data-testid={`row-${v.symbol}`}>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="min-w-0 flex-1 text-ink-2" title={t(`simple.vars.${v.symbol}`)}>{pick(v.labels, v.symbol)}</span>
                    <span className="w-8 text-right tabular-nums text-ink">{score(val?.value ?? v.initial)}</span>
                    <Badge tone={isRealSource(val?.source) ? "good" : src === "tahmini" ? "warm" : "neutral"} className="w-20 justify-center">{t(`school.source.${src}`)}</Badge>
                    <button className="text-accent hover:underline" onClick={() => setEdit(edit === v.symbol ? null : v.symbol)} data-testid={`edit-${v.symbol}`}>{t("school.edit")}</button>
                    {val && <button className="text-muted hover:text-ink" onClick={() => void api.del<School>(`/schools/${s.id}/values/${v.symbol}`).then(done)}>{t("school.clear")}</button>}
                  </div>
                  {val?.note && <div className={cn("mt-0.5 text-[11px] text-muted")}>{val.note}</div>}
                  {edit === v.symbol && <Editor school={s} sym={v.symbol} onDone={done} />}
                </li>
              );
            })}
          </ul>
          <Documents school={s} onDone={done} />
        </div>
      </Dialog>
    </>
  );
}
