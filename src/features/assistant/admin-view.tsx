"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";

interface Data { open: { question: string; count: number }[]; answers: { id: string; question: string; answer: string }[] }

export function AssistantAdminView() {
  const [data, setData] = React.useState<Data | null>(null);
  const [error, setError] = React.useState("");

  const load = React.useCallback(async () => {
    const res = await fetch("/api/assistant/admin").catch(() => null);
    if (res?.ok) setData(await res.json());
    else setError("Could not load the questions.");
  }, []);
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => void load());
    return () => cancelAnimationFrame(frame);
  }, [load]);

  const send = async (method: "POST" | "DELETE", body: object) => {
    setError("");
    const res = await fetch("/api/assistant/admin", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (res?.ok) await load();
    else setError("Not saved. Please try again.");
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!data && !error && <p className="text-sm text-muted-foreground">Loading…</p>}
      {data && (
        <>
          <h2 className="font-semibold">Questions without a good answer ({data.open.length})</h2>
          {!data.open.length && <p className="text-sm text-muted-foreground">Nothing to answer.</p>}
          {data.open.map((q) => (
            <Card key={q.question} question={q.question} note={`Asked ${q.count}×`} answer="" removeLabel="Dismiss"
              onSave={(answer) => send("POST", { question: q.question, answer })} onRemove={() => send("DELETE", { question: q.question, saved: false })} />
          ))}
          <h2 className="font-semibold">Saved answers ({data.answers.length})</h2>
          {data.answers.map((a) => (
            <Card key={a.id} question={a.question} answer={a.answer} removeLabel="Delete"
              onSave={(answer) => send("POST", { question: a.question, answer })} onRemove={() => send("DELETE", { question: a.question, saved: true })} />
          ))}
        </>
      )}
    </div>
  );
}

function Card(props: { question: string; note?: string; answer: string; removeLabel: string; onSave: (answer: string) => void; onRemove: () => void }) {
  const [text, setText] = React.useState(props.answer);
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <p dir="auto" className="font-medium">{props.question}</p>
      {props.note && <p className="text-xs text-muted-foreground">{props.note}</p>}
      <textarea dir="auto" rows={3} maxLength={2000} aria-label={`Answer to: ${props.question}`} value={text} onChange={(e) => setText(e.target.value)}
        className="mt-2 w-full rounded-md border border-input bg-background p-2 text-sm" />
      <div className="mt-2 flex gap-2">
        <Button size="sm" disabled={!text.trim() || text === props.answer} onClick={() => props.onSave(text)}>Save answer</Button>
        <Button size="sm" variant="outline" onClick={props.onRemove}>{props.removeLabel}</Button>
      </div>
    </div>
  );
}
