"use client";
// The robot in the corner: a chat where the person picks a category, then a question. Typed questions go to the AI when it is set up.
import * as React from "react";
import { X } from "lucide-react";
import { Mascot } from "@/components/ui/mascot";
import { TOPICS } from "./assistant-data";
import { AR } from "./assistant-data-ar";
import { TEXT, type Lang } from "./assistant-text";
import { PROJECT_QUESTIONS, lowSheetWarning, projectAnswer, projectFact, type Fact, type LowSheet } from "./assistant-project";
import { loadFacts } from "./assistant-project-load";
import { guideFor, type Guide } from "./assistant-guides";
import { Walk } from "./assistant-walk";
import { search } from "./assistant-search";
import { usePathname, useRouter } from "next/navigation";
import { useActiveProject } from "./active-project";
import { BUTTONS, PLACES, TOUR, TOUR_AR, byHref, byText, highlight, topicOfPage } from "./assistant-guide";

/** `local` lines hold project data and are never sent to the AI */
interface Message { from: "bot" | "me"; text: string; local?: boolean }
/** its text follows the chosen language */
const HELLO: Message = { from: "bot", text: "" };
const chip = "rounded-full border border-border px-3 py-1 text-start text-xs hover:bg-muted disabled:opacity-50";

export function AssistantButton() {
  const [open, setOpen] = React.useState(false);
  const [lang, setLang] = React.useState<Lang>("en");
  const t = TEXT[lang];
  const switchLang = () => {
    const next = lang === "en" ? "ar" : "en";
    setLang(next);
    try { localStorage.setItem("rassa-assistant-lang", next); } catch { /* storage off */ }
  };
  const [messages, setMessages] = React.useState<Message[]>([HELLO]);
  const [category, setCategory] = React.useState<string | null>(null);
  /** the answer being written, and how much of it is on screen */
  const [answer, setAnswer] = React.useState<{ text: string; shown: number; local?: boolean } | null>(null);
  const end = React.useRef<HTMLDivElement>(null);
  /** where the robot was dragged to, from the right and bottom edges, remembered in this browser */
  const [pos, setPos] = React.useState({ right: 16, bottom: 16 });
  const [view, setView] = React.useState({ w: 1280, h: 720 });
  const drag = React.useRef<{ x: number; y: number; right: number; bottom: number; moved: boolean } | null>(null);
  const dragged = React.useRef(false);
  const SIZE = 72;
  const inside = (v: number, room: number) => Math.min(Math.max(v, 0), Math.max(room - SIZE, 0));

  React.useEffect(() => {
    const fit = () => setView({ w: document.documentElement.clientWidth, h: window.innerHeight });
    // read after the first paint: the server does not know the window or the saved place
    const frame = requestAnimationFrame(() => {
      fit();
      try { if (localStorage.getItem("rassa-assistant-lang") === "ar") setLang("ar"); } catch { /* storage off */ }
      try {
        const saved = JSON.parse(localStorage.getItem("rassa-assistant-pos") ?? "");
        if (Number.isFinite(saved.right) && Number.isFinite(saved.bottom)) setPos(saved);
      } catch { /* never moved */ }
    });
    window.addEventListener("resize", fit);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", fit); };
  }, []);

  // kept on screen even after the window gets smaller
  const at = { right: inside(pos.right, view.w), bottom: inside(pos.bottom, view.h) };
  // the chat opens above the robot or below it, to whichever side has room
  const below = at.bottom > view.h / 2, toRight = at.right > view.w / 2;
  const height = Math.max(240, Math.min(512, view.h - (below ? view.h - at.bottom : at.bottom + SIZE) - 8));

  React.useEffect(() => {
    if (!answer) return;
    // a short pause on the dots first, then the text runs out
    const t = setTimeout(() => {
      if (answer.shown < answer.text.length) { setAnswer({ ...answer, shown: answer.shown + 3 }); return; }
      setMessages((m) => [...m, { from: "bot", text: answer.text, local: answer.local }]);
      setAnswer(null);
    }, answer.shown ? 25 : 600);
    return () => clearTimeout(t);
  }, [answer]);

  React.useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages, answer, category, open]);

  const router = useRouter();
  const pathname = usePathname();
  const { activeProjectId } = useActiveProject();
  /** the last question answered, for "Show me" and the thumbs */
  const [last, setLast] = React.useState<{ question: string; category: string; rated: boolean } | null>(null);
  /** plates of the open project that are not ready for nesting */
  const [missing, setMissing] = React.useState({ material: 0, thickness: 0 });
  const [tour, setTour] = React.useState<number | null>(null);
  /** badly used sheets of the saved 2D nest, and the warning the person has already closed */
  const [nest, setNest] = React.useState<{ project: string; low: LowSheet[] } | null>(null);
  const [closed, setClosed] = React.useState("");
  const [walk, setWalk] = React.useState<Guide | null>(null);
  const endWalk = React.useCallback(() => setWalk(null), []);
  /** "Show me": step by step where there is a walk-through, else a ring round one button */
  const showAnswer = (question: string, category: string) => {
    const written = search(question).find((r) => r.sure && r.category === category)?.question ?? (TOPICS.some((x) => x.questions.some(([q]) => q === question)) ? question : undefined);
    const guide = guideFor(category, written);
    if (!guide) { show(PLACES[category].path, BUTTONS[written ?? question] ?? PLACES[category].button); return; }
    if (window.location.pathname + window.location.search !== guide.path) router.push(guide.path);
    setOpen(false);
    setTour(null);
    setWalk(guide);
  };

  React.useEffect(() => {
    let gone = false;
    const load = async () => {
      const res = activeProjectId ? await fetch(`/api/takeoff/drawings?projectId=${activeProjectId}`).catch(() => null) : null;
      const drawings: { parts?: { partType: string; material: string | null; thicknessMm: number | null }[] }[] = res?.ok ? await res.json() : [];
      if (gone) return;
      const plates = drawings.flatMap((d) => d.parts ?? []).filter((p) => p.partType === "PLATE");
      setMissing({ material: plates.filter((p) => !p.material).length, thickness: plates.filter((p) => !p.thicknessMm).length });
    };
    void load();
    return () => { gone = true; };
  }, [activeProjectId, pathname, open]);

  // looked at again when the page changes or the chat opens, and every 20s for a nest that was just optimized
  React.useEffect(() => {
    if (!activeProjectId) return;
    let gone = false, seen: number | null | undefined;
    const check = async () => {
      if (document.hidden) return;
      const res = await fetch(`/api/nesting/workspace?kind=2D&projectId=${activeProjectId}&versionOnly=1`, { cache: "no-store" }).catch(() => null);
      if (!res?.ok) return;
      const { version } = await res.json();
      if (version === seen) return;
      const facts = await loadFacts(activeProjectId, "sheets").catch(() => null);
      if (gone || !facts) return;
      seen = version;
      setNest({ project: activeProjectId, low: facts.nest2d?.low ?? [] });
    };
    void check();
    const timer = setInterval(() => void check(), 20_000);
    return () => { gone = true; clearInterval(timer); };
  }, [activeProjectId, pathname, open]);

  React.useEffect(() => {
    const frame = requestAnimationFrame(() => {
      try { if (!localStorage.getItem("rassa-assistant-tour")) setTour(0); } catch { /* storage off: no tour */ }
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const step = (n: number | null) => {
    setTour(n);
    if (n === null) { try { localStorage.setItem("rassa-assistant-tour", "seen"); } catch { /* shown again next time */ } return; }
    const href = TOUR[n].href;
    if (href) highlight(byHref(href), 4);
  };

  const show = (path: string, button?: string) => {
    if (window.location.pathname + window.location.search !== path) router.push(path);
    setOpen(false);
    highlight(button ? byText(button) : byHref(path));
  };

  const rate = (helpful: boolean) => {
    if (!last) return;
    setLast({ ...last, rated: true });
    void fetch("/api/assistant/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: last.question, helpful }) }).catch(() => {});
  };

  // the topic of the page the person is on comes first
  const here = open ? topicOfPage(pathname, window.location.search) : undefined;
  const topics = [...TOPICS].sort((a, b) => Number(b.category === here) - Number(a.category === here));
  const warnings = [missing.material && `${missing.material} ${t.noMaterial}`, missing.thickness && `${missing.thickness} ${t.noThickness}`].filter(Boolean).join(lang === "ar" ? "، " : ", ");

  /** `question` is the English one: it is what "Show me" and the thumbs go by */
  const low = nest && nest.project === activeProjectId ? nest.low : [];
  const lowText = lowSheetWarning(low, lang);
  const lowKey = `${activeProjectId}:${low.map((s) => `${s.sheet}-${Math.round(s.use)}`).join(",")}`;

  const ask = (question: string, text: string, shown = question) => {
    setMessages((m) => [...m, { from: "me", text: shown }]);
    setAnswer({ text, shown: 0 });
    setLast({ question, category: category ?? "", rated: false });
  };
  const [typed, setTyped] = React.useState("");
  const [mine, setMine] = React.useState(false);
  const askProject = async (fact: Fact, shown: string, language: Lang) => {
    setLast(null);
    setMessages((m) => [...m, { from: "me", text: shown, local: true }]);
    setAsking(true);
    const text = !activeProjectId ? TEXT[language].noProject
      : await loadFacts(activeProjectId, fact).then((f) => projectAnswer(fact, f, language)).catch(() => TEXT[language].failed);
    setAsking(false);
    setAnswer({ text, shown: 0, local: true });
  };
  /** waiting for the AI */
  const [asking, setAsking] = React.useState(false);
  const submit = async () => {
    const text = typed.trim();
    if (!text || answer || asking) return;
    setTyped("");
    const fact = projectFact(text);
    if (fact) { await askProject(fact, text, /\p{Script=Arabic}/u.test(text) ? "ar" : "en"); return; }
    setLast(null);
    const history = messages.slice(1).filter((m) => m.text && !m.local).slice(-6).map((m) => ({ from: m.from, text: m.text.slice(0, 2000) }));
    setMessages((m) => [...m, { from: "me", text }]);
    setAsking(true);
    const res = await fetch("/api/assistant/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text, history }) }).catch(() => null);
    const data: { answer?: string; category?: string } | null = res?.ok ? await res.json().catch(() => null) : null;
    const ai = data?.answer;
    setAsking(false);
    if (ai) {
      setAnswer({ text: ai, shown: 0 });
      setLast({ question: text, category: data.category ?? "", rated: false });
      return;
    }
    // no AI: the written answers, in the language typed
    const arabic = /\p{Script=Arabic}/u.test(text);
    const reply = TEXT[arabic ? "ar" : "en"];
    const written = (category: string, question: string) => {
      const i = TOPICS.find((x) => x.category === category)?.questions.findIndex(([q]) => q === question) ?? -1;
      return (arabic ? AR[category]?.questions[i] : TOPICS.find((x) => x.category === category)?.questions[i]) ?? [question, ""];
    };
    const [best, ...others] = search(text);
    if (best?.sure) {
      setCategory(best.category);
      setAnswer({ text: written(best.category, best.question)[1], shown: 0 });
      setLast({ question: best.question, category: best.category, rated: false });
      return;
    }
    setLast(null);
    setCategory(best?.category ?? null);
    const close = [best, ...others].filter(Boolean).slice(0, 3).map((r) => `• ${written(r.category, r.question)[0]}`).join("\n");
    setAnswer({ text: close ? `${reply.unsure}\n${close}` : reply.unknown, shown: 0 });
    // kept with the thumbs, so the missing answers can be written later
    void fetch("/api/assistant/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text.slice(0, 200), helpful: false }) }).catch(() => {});
  };
  const bubble = (m: Message, key: React.Key) => (
    <p key={key} dir="auto" className={m.from === "me" ? "ms-8 self-end rounded-xl bg-primary px-3 py-2 text-primary-foreground" : "me-8 self-start whitespace-pre-line rounded-xl bg-muted px-3 py-2"}>{m.text || t.hello}</p>
  );
  const topic = TOPICS.find((t) => t.category === category);

  return (
    <>
    {walk && <Walk key={walk.steps[0].text.en} guide={walk} lang={lang} onEnd={endWalk} />}
    <div style={at} className="fixed z-40 h-[72px] w-[72px] print:hidden" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      {tour !== null && !open && (
        <div role="dialog" aria-label="Tour" style={{ ...(below ? { top: SIZE } : { bottom: SIZE }), ...(toRight ? { left: 0 } : { right: 0 }) }} className="absolute w-64 rounded-xl border border-border bg-card p-3 text-sm text-foreground shadow-xl">
          <p dir="auto">{lang === "ar" ? TOUR_AR[tour] : TOUR[tour].text}</p>
          <div className="mt-2 flex items-center justify-between text-xs">
            <button type="button" className="text-muted-foreground" onClick={() => step(null)}>{t.skip}</button>
            <span className="text-muted-foreground">{tour + 1} / {TOUR.length}</span>
            <button type="button" className="font-semibold text-primary" onClick={() => step(tour + 1 < TOUR.length ? tour + 1 : null)}>{tour + 1 < TOUR.length ? t.next : t.done}</button>
          </div>
        </div>
      )}
      {!!lowText && !open && tour === null && closed !== lowKey && (
        <div role="status" dir={lang === "ar" ? "rtl" : "ltr"} style={{ ...(below ? { top: SIZE } : { bottom: SIZE }), ...(toRight ? { left: 0 } : { right: 0 }) }} className="absolute w-64 rounded-xl border border-amber-500 bg-card p-3 text-sm text-foreground shadow-xl">
          <p className="whitespace-pre-line">{lowText}</p>
          <div className="mt-2 flex justify-between text-xs">
            <button type="button" className="text-muted-foreground" onClick={() => setClosed(lowKey)}>{t.close}</button>
            <button type="button" className="font-semibold text-primary" onClick={() => { setClosed(lowKey); show("/takeoff/nesting", "Optimize nest"); }}>{t.showMe}</button>
          </div>
        </div>
      )}
      {(!!warnings || !!lowText) && !open && <span aria-label="Something needs checking" className="pointer-events-none absolute right-0 top-0 rounded-full bg-amber-500 px-1.5 text-xs font-bold text-white">!</span>}
      {open && (
        <section aria-label="Assistant" dir={lang === "ar" ? "rtl" : "ltr"} style={{ height, ...(below ? { top: SIZE } : { bottom: SIZE }), ...(toRight ? { left: 0 } : { right: 0 }) }} className="absolute flex w-96 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-border bg-card text-sm text-foreground shadow-xl">
          <div className="flex items-center gap-2 border-b border-border p-2">
            <Mascot mood={answer ? "laptop" : "wave"} />
            <p className="flex-1 font-semibold">{lang === "ar" ? "أرصّو" : "Arasso"}</p>
            <button type="button" className={chip} onClick={switchLang}>{lang === "en" ? "عربي" : "English"}</button>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
          </div>
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3" aria-live="polite">
            {messages.map(bubble)}
            {answer && bubble({ from: "bot", text: answer.shown ? answer.text.slice(0, answer.shown) : t.typing }, "typing")}
            {asking && bubble({ from: "bot", text: t.typing }, "asking")}
            {last && !answer && messages.length > 1 && (
              <div className="flex flex-wrap items-center gap-1">
                {PLACES[last.category] && <button type="button" className={`${chip} text-primary`} onClick={() => showAnswer(last.question, last.category)}>{t.showMe}</button>}
                {last.rated ? <span className="text-xs text-muted-foreground">{t.thanks}</span> : (
                  <>
                    <button type="button" aria-label="Helpful" className={chip} onClick={() => rate(true)}>👍</button>
                    <button type="button" aria-label="Not helpful" className={chip} onClick={() => rate(false)}>👎</button>
                  </>
                )}
              </div>
            )}
            {warnings && (
              <div className="me-8 self-start rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2">
                <p>{t.check} {warnings}.</p>
                <button type="button" className="text-xs font-semibold text-primary underline" onClick={() => show("/takeoff")}>{t.openList}</button>
              </div>
            )}
            {lowText && (
              <div className="me-8 self-start rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2">
                <p className="whitespace-pre-line">{lowText}</p>
                <button type="button" className="text-xs font-semibold text-primary underline" onClick={() => show("/takeoff/nesting", "Optimize nest")}>{t.showMe}</button>
              </div>
            )}
            <div ref={end} />
          </div>
          <div className="flex gap-1 border-t border-border p-2">
            <input value={typed} dir="auto" maxLength={200} aria-label="Your question" placeholder={t.placeholder} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-sm" />
            <button type="button" className={chip} disabled={!typed.trim() || !!answer || asking} onClick={submit}>{t.send}</button>
          </div>
          <p className="px-2 pb-1 text-[10px] text-muted-foreground">{t.note}</p>
          <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto border-t border-border p-2">
            {mine ? (
              <>
                <button type="button" className={`${chip} font-semibold text-primary`} onClick={() => setMine(false)}>{t.topics}</button>
                {(Object.keys(PROJECT_QUESTIONS) as Fact[]).map((f) => (
                  <button key={f} type="button" disabled={!!answer || asking} className={chip} onClick={() => void askProject(f, PROJECT_QUESTIONS[f][lang], lang)}>{PROJECT_QUESTIONS[f][lang]}</button>
                ))}
              </>
            ) : topic ? (
              <>
                <button type="button" className={`${chip} font-semibold text-primary`} onClick={() => setCategory(null)}>{t.topics}</button>
                {topic.questions.map(([q, a], i) => {
                  const [shown, text] = lang === "ar" ? AR[topic.category].questions[i] : [q, a];
                  return <button key={q} type="button" disabled={!!answer} className={chip} onClick={() => ask(q, text, shown)}>{shown}</button>;
                })}
              </>
            ) : (
              <>
                <button type="button" className={`${chip} border-primary font-semibold text-primary`} onClick={() => setMine(true)}>{t.myProject}</button>
                {topics.map((x) => <button key={x.category} type="button" className={x.category === here ? `${chip} border-primary font-semibold text-primary` : chip} onClick={() => setCategory(x.category)}>{lang === "ar" ? AR[x.category].label : x.category}</button>)}
                <button type="button" className={chip} onClick={() => { setOpen(false); step(0); }}>{t.tour}</button>
              </>
            )}
          </div>
        </section>
      )}
      <button type="button" aria-label="Assistant (drag to move)" title="Drag to move" aria-expanded={open}
        className="assistant-robot h-full w-full cursor-grab touch-none select-none rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
        onPointerDown={(e) => { dragged.current = false; drag.current = { x: e.clientX, y: e.clientY, ...at, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 5) return; // a shaky click is still a click
          d.moved = dragged.current = true;
          setPos({ right: inside(d.right - dx, view.w), bottom: inside(d.bottom - dy, view.h) });
        }}
        onPointerUp={() => {
          if (drag.current?.moved) try { localStorage.setItem("rassa-assistant-pos", JSON.stringify(pos)); } catch { /* storage off */ }
          drag.current = null;
        }}
        onPointerCancel={() => { drag.current = null; }}
        onClick={() => { if (!dragged.current) setOpen((v) => !v); dragged.current = false; }}>
        <span className="assistant-body pointer-events-none relative block h-full w-full">
          {/* the shadow stays on the ground and gets smaller as the robot rises */}
          <span aria-hidden className="mascot-shadow" />
          {/* both poses are loaded, so the change on hover is instant */}
          <span className="mascot-float relative block h-full w-full">
            <Mascot mood="support" className="pose-rest h-full w-full drop-shadow-lg" />
            <Mascot mood="wave" className="pose-hover absolute inset-0 h-full w-full drop-shadow-lg" />
          </span>
        </span>
      </button>
    </div>
    </>
  );
}
