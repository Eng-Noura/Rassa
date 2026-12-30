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
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2 print:hidden" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      {open && (
        <section aria-label="Assistant" className="flex h-[70vh] max-h-[32rem] w-96 max-w-[calc(100vw-2rem)] flex-col rounded-xl border border-border bg-card text-sm text-foreground shadow-xl">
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
      <button type="button" aria-label="Assistant" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="rounded-full border border-border bg-card p-1 shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Mascot mood="support" className="h-14 w-14" />
      </button>
    </div>
  );
}
