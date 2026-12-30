"use client";
// The robot in the corner: a chat where the person picks a category, then a question. Typed questions go to the AI when it is set up.
import * as React from "react";
import { X } from "lucide-react";
import { Mascot } from "@/components/ui/mascot";
import { TOPICS } from "./assistant-data";
import { search } from "./assistant-search";
import { usePathname, useRouter } from "next/navigation";
import { useActiveProject } from "./active-project";
import { BUTTONS, PLACES, TOUR, byHref, byText, highlight, topicOfPage } from "./assistant-guide";

interface Message { from: "bot" | "me"; text: string }
const HELLO: Message = { from: "bot", text: "Hi! I’m ARasso, your Rassa assistant. Choose a topic." };
const chip = "rounded-full border border-border px-3 py-1 text-left text-xs hover:bg-muted disabled:opacity-50";

export function AssistantButton() {
  const [open, setOpen] = React.useState(false);
  const [messages, setMessages] = React.useState<Message[]>([HELLO]);
  const [category, setCategory] = React.useState<string | null>(null);
  /** the answer being written, and how much of it is on screen */
  const [answer, setAnswer] = React.useState<{ text: string; shown: number } | null>(null);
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
      setMessages((m) => [...m, { from: "bot", text: answer.text }]);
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
  const warnings = [missing.material && `${missing.material} without a material`, missing.thickness && `${missing.thickness} without a thickness`].filter(Boolean).join(", ");

  const ask = (question: string, text: string) => {
    setMessages((m) => [...m, { from: "me", text: question }]);
    setAnswer({ text, shown: 0 });
    setLast({ question, category: category ?? "", rated: false });
  };
  const [typed, setTyped] = React.useState("");
  /** waiting for the AI */
  const [asking, setAsking] = React.useState(false);
  const submit = async () => {
    const text = typed.trim();
    if (!text || answer || asking) return;
    setTyped("");
    setLast(null);
    const history = messages.slice(1).slice(-6).map((m) => ({ from: m.from, text: m.text.slice(0, 2000) }));
    setMessages((m) => [...m, { from: "me", text }]);
    setAsking(true);
    const res = await fetch("/api/assistant/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text, history }) }).catch(() => null);
    const ai: string | undefined = res?.ok ? (await res.json().catch(() => null))?.answer : undefined;
    setAsking(false);
    if (ai) {
      setAnswer({ text: ai, shown: 0 });
      setLast({ question: text, category: "", rated: false });
      return;
    }
    // no AI: the written answers
    const [best, ...others] = search(text);
    if (best?.sure) {
      setCategory(best.category);
      setAnswer({ text: best.answer, shown: 0 });
      setLast({ question: best.question, category: best.category, rated: false });
      return;
    }
    setLast(null);
    setCategory(best?.category ?? null);
    const close = [best, ...others].filter(Boolean).slice(0, 3).map((r) => `• ${r.question}`).join("\n");
    setAnswer({ text: close ? `I am not sure. Did you mean one of these? Choose it below.\n${close}` : "I don’t know that one yet. Choose a topic below.", shown: 0 });
    // kept with the thumbs, so the missing answers can be written later
    void fetch("/api/assistant/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text.slice(0, 200), helpful: false }) }).catch(() => {});
  };
  const bubble = (m: Message, key: React.Key) => (
    <p key={key} dir="auto" className={m.from === "me" ? "ml-8 self-end rounded-xl bg-primary px-3 py-2 text-primary-foreground" : "mr-8 self-start whitespace-pre-line rounded-xl bg-muted px-3 py-2"}>{m.text}</p>
  );
  const topic = TOPICS.find((t) => t.category === category);

  return (
    <div style={at} className="fixed z-40 h-[72px] w-[72px] print:hidden" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      {tour !== null && !open && (
        <div role="dialog" aria-label="Tour" style={{ ...(below ? { top: SIZE } : { bottom: SIZE }), ...(toRight ? { left: 0 } : { right: 0 }) }} className="absolute w-64 rounded-xl border border-border bg-card p-3 text-sm text-foreground shadow-xl">
          <p>{TOUR[tour].text}</p>
          <div className="mt-2 flex items-center justify-between text-xs">
            <button type="button" className="text-muted-foreground" onClick={() => step(null)}>Skip</button>
            <span className="text-muted-foreground">{tour + 1} / {TOUR.length}</span>
            <button type="button" className="font-semibold text-primary" onClick={() => step(tour + 1 < TOUR.length ? tour + 1 : null)}>{tour + 1 < TOUR.length ? "Next" : "Done"}</button>
          </div>
        </div>
      )}
      {!!warnings && !open && <span aria-label="Parts need checking" className="pointer-events-none absolute right-0 top-0 rounded-full bg-amber-500 px-1.5 text-xs font-bold text-white">!</span>}
      {open && (
        <section aria-label="Assistant" style={{ height, ...(below ? { top: SIZE } : { bottom: SIZE }), ...(toRight ? { left: 0 } : { right: 0 }) }} className="absolute flex w-96 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-border bg-card text-sm text-foreground shadow-xl">
          <div className="flex items-center gap-2 border-b border-border p-2">
            <Mascot mood={answer ? "laptop" : "wave"} />
            <p className="flex-1 font-semibold">ARasso</p>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
          </div>
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3" aria-live="polite">
            {messages.map(bubble)}
            {answer && bubble({ from: "bot", text: answer.shown ? answer.text.slice(0, answer.shown) : "Typing…" }, "typing")}
            {asking && bubble({ from: "bot", text: "Typing…" }, "asking")}
            {last && !answer && messages.length > 1 && (
              <div className="flex flex-wrap items-center gap-1">
                {PLACES[last.category] && <button type="button" className={`${chip} text-primary`} onClick={() => show(PLACES[last.category].path, BUTTONS[last.question] ?? PLACES[last.category].button)}>Show me</button>}
                {last.rated ? <span className="text-xs text-muted-foreground">Thanks!</span> : (
                  <>
                    <button type="button" aria-label="Helpful" className={chip} onClick={() => rate(true)}>👍</button>
                    <button type="button" aria-label="Not helpful" className={chip} onClick={() => rate(false)}>👎</button>
                  </>
                )}
              </div>
            )}
            {warnings && (
              <div className="mr-8 self-start rounded-xl border border-amber-500/50 bg-amber-500/10 px-3 py-2">
                <p>Before nesting, check your plates: {warnings}.</p>
                <button type="button" className="text-xs font-semibold text-primary underline" onClick={() => show("/takeoff")}>Open the Part List</button>
              </div>
            )}
            <div ref={end} />
          </div>
          <div className="flex gap-1 border-t border-border p-2">
            <input value={typed} dir="auto" maxLength={200} aria-label="Your question" placeholder="Type your question… اكتب سؤالك" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-sm" />
            <button type="button" className={chip} disabled={!typed.trim() || !!answer || asking} onClick={submit}>Send</button>
          </div>
          <p className="px-2 pb-1 text-[10px] text-muted-foreground">Typed questions may be sent to Google’s AI. Don’t enter confidential details.</p>
          <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto border-t border-border p-2">
            {topic ? (
              <>
                <button type="button" className={`${chip} font-semibold text-primary`} onClick={() => setCategory(null)}>← Topics</button>
                {topic.questions.map(([q, a]) => <button key={q} type="button" disabled={!!answer} className={chip} onClick={() => ask(q, a)}>{q}</button>)}
              </>
            ) : (
              <>
                {topics.map((t) => <button key={t.category} type="button" className={t.category === here ? `${chip} border-primary font-semibold text-primary` : chip} onClick={() => setCategory(t.category)}>{t.category}</button>)}
                <button type="button" className={chip} onClick={() => { setOpen(false); step(0); }}>Take the tour</button>
              </>
            )}
          </div>
        </section>
      )}
      <button type="button" aria-label="Assistant (drag to move)" title="Drag to move" aria-expanded={open}
        className="h-full w-full cursor-grab touch-none select-none rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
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
        <span className="pointer-events-none relative block h-full w-full">
          {/* the shadow stays on the ground and gets smaller as the robot rises */}
          <span aria-hidden className="mascot-shadow" />
          <Mascot mood="support" className="mascot-float relative h-full w-full drop-shadow-lg" />
        </span>
      </button>
    </div>
  );
}
