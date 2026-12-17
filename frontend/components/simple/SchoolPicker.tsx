"use client";

import { useEffect, useState } from "react";
import { Check, Loader2, School as SchoolIcon, X } from "lucide-react";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { PROVINCES, type CatalogItem, type School } from "@/lib/school";
import { Button, Dialog, Field, Input, Select } from "@/components/ui";

const STATUS_ICON = { ok: Check, skipped: X, failed: X } as const;

export function SchoolPicker({ school, onPick }: { school: School | null; onPick: (id: string | null) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [il, setIl] = useState(6);
  const [q, setQ] = useState("");
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [mine, setMine] = useState<School[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collecting, setCollecting] = useState<School | null>(null);

  useEffect(() => {
    if (open) void api.get<School[]>("/schools").then(setMine).catch(() => setMine([]));
  }, [open]);

  const search = async () => {
    setBusy(true);
    setError(null);
    try {
      setItems((await api.get<{ items: CatalogItem[] }>(`/schools/catalog?il=${il}&q=${encodeURIComponent(q)}`)).items);
    } catch {
      setError(t("school.listError"));
      setItems(null);
    } finally {
      setBusy(false);
    }
  };

  const choose = async (it: CatalogItem) => {
    setBusy(true);
    try {
      const s = await api.post<School>("/schools", it);
      setCollecting({ ...s, collect_steps: [] });
      const done = await api.post<School>(`/schools/${s.id}/collect`);
      setCollecting(done);
      onPick(done.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        onClick={() => { setCollecting(null); setOpen(true); }}
        data-testid="school-picker"
        className="flex min-w-0 max-w-[45vw] items-center gap-1.5 rounded-md border border-line px-2 py-1 text-xs text-ink-2 hover:text-ink"
      >
        <SchoolIcon size={13} className="shrink-0" />
        <span className="truncate">{school?.name ?? t("school.demo")}</span>
      </button>
      <Dialog open={open} onOpenChange={setOpen} title={t("school.pickTitle")} wide>
        {collecting ? (
          <div className="space-y-2" data-testid="collect-progress">
            <div className="text-sm font-medium text-ink">{collecting.name}</div>
            {busy && <div className="flex items-center gap-2 text-xs text-muted"><Loader2 size={13} className="animate-spin" /> {t("school.collecting")}</div>}
            <ul className="space-y-1">
              {(collecting.collect_steps ?? []).map((s) => {
                const Icon = STATUS_ICON[s.status];
                return (
                  <li key={s.step} className="flex items-start gap-2 text-xs">
                    <Icon size={13} className={s.status === "ok" ? "text-[#7fd47f]" : "text-muted"} />
                    <span className="text-ink-2">{t(`school.steps.${s.step}`)} — {t(`school.status.${s.status}`)}</span>
                    <span className="text-muted">{s.detail}</span>
                  </li>
                );
              })}
            </ul>
            {!busy && <Button variant="primary" onClick={() => setOpen(false)} data-testid="collect-done">OK</Button>}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-end">
              <Field label={t("school.province")}>
                <Select value={il} onChange={(e) => setIl(Number(e.target.value))} data-testid="school-il">
                  {PROVINCES.map((p, i) => <option key={p} value={i + 1}>{p}</option>)}
                </Select>
              </Field>
              <Field label={t("school.search")}>
                <Input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void search()} data-testid="school-q" />
              </Field>
              <Button variant="primary" onClick={() => void search()} disabled={busy} data-testid="school-search">{t("school.searchBtn")}</Button>
            </div>
            {error && <p role="alert" className="text-xs text-[#f09a9a]">{error}</p>}
            {items && (items.length === 0 ? <p className="text-xs text-muted">{t("school.noResults")}</p> : (
              <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-md border border-line" data-testid="school-results">
                {items.map((it) => (
                  <li key={it.code || it.name}>
                    <button className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-panel-2" onClick={() => void choose(it)} disabled={busy}>
                      <span className="truncate text-ink">{it.name}</span>
                      <span className="shrink-0 text-xs text-muted">{it.ilce}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
              {mine.length > 0 && <span className="text-xs text-muted">{t("school.mine")}:</span>}
              {mine.map((s) => (
                <button key={s.id} onClick={() => { onPick(s.id); setOpen(false); }} className="rounded-full border border-line px-2.5 py-1 text-xs text-ink-2 hover:text-ink">{s.name}</button>
              ))}
              <button onClick={() => { onPick(null); setOpen(false); }} className="ml-auto rounded-full border border-line px-2.5 py-1 text-xs text-ink-2 hover:text-ink" data-testid="school-demo">
                {t("school.useDemo")}
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
