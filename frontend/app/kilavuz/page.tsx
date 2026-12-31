"use client";

import Link from "next/link";
import { ArrowLeft, CircleHelp, Download, FlaskConical, TriangleAlert } from "lucide-react";
import { LangSwitch } from "@/components/shell/AppShell";
import { GUIDE, type Block } from "@/lib/guide";
import { useI18n } from "@/lib/i18n";

const INDICATORS: [string, string[]][] = [["ENV", ["E", "F", "O", "M"]], ["SOC", ["C", "T", "J", "H"]], ["ORG", ["A", "R", "L", "K"]], ["SUP", ["S", "TR", "P", "IF"]]];

function View({ b }: { b: Block }) {
  const { lang } = useI18n();
  if ("p" in b) return <p>{b.p}</p>;
  if ("steps" in b) return <ol className="list-decimal space-y-1.5 pl-6 marker:font-semibold marker:text-accent-strong">{b.steps.map((s) => <li key={s} className="pl-1">{s}</li>)}</ol>;
  if ("list" in b) return (
    <dl className="divide-y divide-line rounded-md border border-line print:rounded-none print:border-x-0 print:border-b-0">
      {b.list.map(([k, v]) => <div key={k} className="break-inside-avoid gap-4 px-3 py-2 sm:grid sm:grid-cols-[220px_1fr]"><dt className="font-medium text-ink">{k}</dt><dd>{v}</dd></div>)}
    </dl>
  );
  // eslint-disable-next-line @next/next/no-img-element -- static screenshots, also printed to PDF
  if ("img" in b) return <img src={`/guide/${lang}-${b.img}.jpg`} alt={b.alt} className="mx-auto w-full break-inside-avoid rounded-md border border-line print:max-h-[10.8cm] print:w-auto" />;
  if ("note" in b) return <p className="flex break-inside-avoid gap-2 rounded-md border border-warm/50 bg-warm/10 p-3 text-ink"><TriangleAlert size={18} className="mt-0.5 shrink-0 text-warm" aria-hidden />{b.note}</p>;
  return (
    <div className="break-inside-avoid rounded-md border border-accent/60 bg-accent/10 p-3">
      <h3 className="flex items-center gap-2 font-semibold text-ink"><FlaskConical size={17} className="text-accent" aria-hidden />{b.task}</h3>
      <ol className="mt-1.5 list-decimal space-y-1 pl-6">{b.do.map((s) => <li key={s}>{s}</li>)}</ol>
      <p className="mt-2 border-t border-accent/40 pt-2"><b className="text-ink">{lang === "tr" ? "Ne göreceksiniz? " : "What you will see: "}</b>{b.see}</p>
    </div>
  );
}

export default function GuidePage() {
  const { t, lang } = useI18n();
  const sections = GUIDE[lang];
  const glossary = { id: "gostergeler", title: lang === "tr" ? "Göstergeler sözlüğü" : "Glossary of indicators" };
  return (
    <div className="min-h-screen bg-plane" data-testid="guide">
      <header className="sticky top-0 z-10 border-b border-line bg-panel print:hidden">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 px-4 py-2">
          <Link href="/" className="mr-auto flex items-center gap-1 text-sm text-ink-2 hover:text-ink"><ArrowLeft size={15} /> {t("guide.back")}</Link>
          <Link href="/?tur" className="flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-[13px] text-ink-2 hover:text-ink"><CircleHelp size={14} /> {t("guide.tour")}</Link>
          <a href={`/kilavuz-${lang}.pdf`} download data-testid="guide-pdf" className="flex items-center gap-1 rounded-md bg-accent px-2.5 py-1 text-[13px] text-white"><Download size={14} /> {t("guide.pdf")}</a>
          <LangSwitch />
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 text-[15px] leading-relaxed text-ink-2 print:max-w-none print:p-0 print:text-[10.5pt] print:leading-normal">
        <p className="text-sm text-muted">{t("simple.title")}</p>
        <h1 className="text-3xl font-bold text-ink">{t("guide.title")}</h1>
        <nav aria-label={t("guide.contents")} className="mt-4 rounded-md border border-line bg-panel p-3">
          <h2 className="text-sm font-semibold text-ink">{t("guide.contents")}</h2>
          <ol className="mt-1 list-decimal gap-x-6 pl-6 text-sm sm:columns-2 print:columns-2">
            {[...sections, glossary].map((s) => <li key={s.id}><a href={`#${s.id}`} className="hover:text-ink hover:underline">{s.title}</a></li>)}
          </ol>
        </nav>
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="mt-8 scroll-mt-16 space-y-3 print:mt-6">
            <h2 className="break-after-avoid text-xl font-semibold text-ink">{i + 1}. {s.title}</h2>
            {s.blocks.map((b, k) => <View key={k} b={b} />)}
          </section>
        ))}
        <section id={glossary.id} className="mt-8 scroll-mt-16 space-y-3 print:mt-6">
          <h2 className="break-after-avoid text-xl font-semibold text-ink">{sections.length + 1}. {glossary.title}</h2>
          {INDICATORS.map(([d, vars]) => (
            <div key={d} className="break-inside-avoid">
              <h3 className="font-semibold text-ink">{t(`simple.domains.${d}`)}</h3>
              <View b={{ list: vars.map((v) => [t(`simple.names.${v}`), t(`simple.vars.${v}`)]) }} />
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
