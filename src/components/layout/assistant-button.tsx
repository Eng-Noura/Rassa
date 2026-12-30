"use client";
// The robot in the corner: a chat where the person picks a category, then a question. No AI and no network calls.
import * as React from "react";
import { X } from "lucide-react";
import { Mascot } from "@/components/ui/mascot";
import { TOPICS } from "./assistant-data";

interface Message { from: "bot" | "me"; text: string }
const HELLO: Message = { from: "bot", text: "Hi! I’m the Rassa assistant. Choose a topic." };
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

  const ask = (question: string, text: string) => {
    setMessages((m) => [...m, { from: "me", text: question }]);
    setAnswer({ text, shown: 0 });
  };
  const bubble = (m: Message, key: React.Key) => (
    <p key={key} className={m.from === "me" ? "ml-8 self-end rounded-xl bg-primary px-3 py-2 text-primary-foreground" : "mr-8 self-start whitespace-pre-line rounded-xl bg-muted px-3 py-2"}>{m.text}</p>
  );
  const topic = TOPICS.find((t) => t.category === category);

  return (
    <div style={at} className="fixed z-40 h-[72px] w-[72px] print:hidden" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      {open && (
        <section aria-label="Assistant" style={{ height, ...(below ? { top: SIZE } : { bottom: SIZE }), ...(toRight ? { left: 0 } : { right: 0 }) }} className="absolute flex w-96 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-border bg-card text-sm text-foreground shadow-xl">
          <div className="flex items-center gap-2 border-b border-border p-2">
            <Mascot mood={answer ? "laptop" : "wave"} />
            <p className="flex-1 font-semibold">Rassa assistant</p>
            <button type="button" aria-label="Close" onClick={() => setOpen(false)}><X className="h-4 w-4" /></button>
          </div>
          <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-3" aria-live="polite">
            {messages.map(bubble)}
            {answer && bubble({ from: "bot", text: answer.shown ? answer.text.slice(0, answer.shown) : "Typing…" }, "typing")}
            <div ref={end} />
          </div>
          <div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto border-t border-border p-2">
            {topic ? (
              <>
                <button type="button" className={`${chip} font-semibold text-primary`} onClick={() => setCategory(null)}>← Topics</button>
                {topic.questions.map(([q, a]) => <button key={q} type="button" disabled={!!answer} className={chip} onClick={() => ask(q, a)}>{q}</button>)}
              </>
            ) : TOPICS.map((t) => <button key={t.category} type="button" className={chip} onClick={() => setCategory(t.category)}>{t.category}</button>)}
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
        <Mascot mood="support" className="pointer-events-none h-full w-full drop-shadow-lg" />
      </button>
    </div>
  );
}
