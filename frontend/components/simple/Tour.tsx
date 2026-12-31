"use client";

// Guided tour: a spotlight on one [data-tour] element at a time with a short explanation.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui";

export const TOUR_STEPS = ["school", "score", "play", "presets", "actions", "adverse", "map", "sandbox", "recs", "advanced"] as const;
const CARD_W = 340, CARD_H = 210;

export function Tour({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const [i, setI] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const next = useRef<HTMLButtonElement>(null);
  const key = TOUR_STEPS[i];

  useEffect(() => {
    const el = document.querySelector(`[data-tour=${key}]`);
    el?.scrollIntoView({ block: "center" });
    const measure = () => setBox(el?.getBoundingClientRect() ?? null);
    measure();
    next.current?.focus({ preventScroll: true });
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    return () => { window.removeEventListener("scroll", measure, true); window.removeEventListener("resize", measure); };
  }, [key]);

  useEffect(() => {
    const esc = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  const vw = typeof window === "undefined" ? 0 : window.innerWidth, vh = typeof window === "undefined" ? 0 : window.innerHeight;
  const clamp = (v: number, max: number) => Math.max(8, Math.min(v, max - 8));
  let pos: React.CSSProperties = { left: clamp((vw - CARD_W) / 2, vw - CARD_W), bottom: 16 };
  if (box && vw > 700) {
    if (box.left > CARD_W + 24) pos = { left: box.left - CARD_W - 16, top: clamp(box.top, vh - CARD_H) };
    else if (box.right + CARD_W + 24 < vw) pos = { left: box.right + 16, top: clamp(box.top, vh - CARD_H) };
    else pos = box.bottom + CARD_H + 16 < vh ? { left: clamp(box.left, vw - CARD_W), top: box.bottom + 12 } : { left: clamp(box.left, vw - CARD_W), top: clamp(box.top - CARD_H - 12, vh - CARD_H) };
  }
  const last = i === TOUR_STEPS.length - 1;
  return (
    <div className="fixed inset-0 z-50" data-testid="tour">
      {box && <div className="pointer-events-none fixed rounded-lg border-2 border-accent shadow-[0_0_0_9999px_rgba(0,0,0,.66)]" style={{ left: box.left - 5, top: box.top - 5, width: box.width + 10, height: box.height + 10 }} aria-hidden />}
      <div role="dialog" aria-modal aria-label={t(`tour.steps.${key}.title`)} style={{ ...pos, width: Math.min(CARD_W, vw - 16) }} className="fixed rounded-lg border border-line-strong bg-panel p-4 shadow-2xl">
        <p className="text-xs text-muted">{t("tour.count", { i: i + 1, n: TOUR_STEPS.length })}</p>
        <h2 className="mt-0.5 text-base font-semibold text-ink">{t(`tour.steps.${key}.title`)}</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{t(`tour.steps.${key}.text`)}</p>
        {last && <Link href="/kilavuz" className="mt-1 inline-block text-sm text-accent-strong underline">{t("tour.guide")}</Link>}
        <div className="mt-3 flex items-center gap-2">
          <button onClick={onClose} className="mr-auto text-[13px] text-muted hover:text-ink" data-testid="tour-close">{t("tour.close")}</button>
          {i > 0 && <Button variant="outline" onClick={() => setI(i - 1)}>{t("tour.back")}</Button>}
          <Button ref={next} variant="primary" onClick={() => (last ? onClose() : setI(i + 1))} data-testid="tour-next">{t(last ? "tour.done" : "tour.next")}</Button>
        </div>
      </div>
    </div>
  );
}
