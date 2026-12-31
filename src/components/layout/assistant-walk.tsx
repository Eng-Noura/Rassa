"use client";
// The card and the ring of a step-by-step walk-through.
import * as React from "react";
import type { Guide } from "./assistant-guides";
import { TEXT, type Lang } from "./assistant-text";

export function Walk({ guide, lang, onEnd }: { guide: Guide; lang: Lang; onEnd: () => void }) {
  const [n, setN] = React.useState(0);
  const step = guide.steps[n];
  const t = TEXT[lang];
  const next = React.useCallback(() => { if (n + 1 < guide.steps.length) setN(n + 1); else onEnd(); }, [n, guide, onEnd]);

  React.useEffect(() => {
    const target = step.button;
    if (!target) return;
    const is = (el: Element) => el.textContent?.trim().startsWith(target);
    let ringed: HTMLElement | undefined, ring: Animation | undefined;
    // looked for again and again: the button may only appear after a page, a menu or a window opens
    const timer = setInterval(() => {
      const el = [...document.querySelectorAll<HTMLElement>('button, a, [role="menuitem"]')].find((x) => x.getClientRects().length > 0 && is(x));
      if (el === ringed) return;
      ring?.cancel();
      ringed = el;
      el?.scrollIntoView({ block: "nearest" });
      ring = el?.animate([{ outline: "3px solid #f59e0b", outlineOffset: "3px" }, { outline: "3px solid #f59e0b", outlineOffset: "7px" }, { outline: "3px solid #f59e0b", outlineOffset: "3px" }], { duration: 1000, iterations: Infinity });
    }, 400);
    const pressed = (e: MouseEvent) => {
      const el = (e.target as Element).closest('button, a, [role="menuitem"]');
      if (el && is(el)) next();
    };
    document.addEventListener("click", pressed, true);
    return () => { clearInterval(timer); ring?.cancel(); document.removeEventListener("click", pressed, true); };
  }, [step, next]);

  return (
    <div role="status" dir={lang === "ar" ? "rtl" : "ltr"} className="pointer-events-auto fixed left-1/2 top-2 z-[60] w-80 max-w-[calc(100vw-1rem)] -translate-x-1/2 rounded-xl border border-amber-500 bg-card p-3 text-sm text-foreground shadow-xl print:hidden">
      <p>{step.text[lang]}</p>
      <div className="mt-2 flex items-center justify-between text-xs">
        <button type="button" className="text-muted-foreground" onClick={onEnd}>{t.close}</button>
        <span className="text-muted-foreground">{n + 1} / {guide.steps.length}</span>
        <button type="button" className="font-semibold text-primary" onClick={next}>{n + 1 < guide.steps.length ? t.next : t.done}</button>
      </div>
    </div>
  );
}
