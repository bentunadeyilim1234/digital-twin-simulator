"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { LangSwitch } from "@/components/shell/AppShell";

export default function KvkkPage() {
  const { t, tl } = useI18n();
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 lg:p-8" data-testid="kvkk">
      <div className="flex items-center justify-between gap-2">
        <Link href="/" className="flex items-center gap-1 text-xs text-ink-2 hover:text-ink"><ArrowLeft size={13} /> {t("simple.toSimple")}</Link>
        <LangSwitch />
      </div>
      <h1 className="text-xl font-semibold text-ink">{t("kvkk.title")}</h1>
      <p className="rounded-md border border-[#5b4520] bg-[#1a160d] px-3 py-2 text-xs text-[#e7c27a]">{t("kvkk.draft")}</p>
      <ol className="list-decimal space-y-3 pl-5 text-sm leading-relaxed text-ink-2">
        {tl("kvkk.sections").map((p) => <li key={p.slice(0, 24)}>{p}</li>)}
      </ol>
    </div>
  );
}
