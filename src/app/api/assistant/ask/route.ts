import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/server/auth/config";
import { TOPICS } from "@/components/layout/assistant-data";
import { questionKey } from "@/components/layout/assistant-key";
import { prisma } from "@/server/db/client";

// The robot's AI answer (Google Gemini). Only the typed question, the last few chat lines and the written help are sent:
// never project data. Without GEMINI_API_KEY, or on any failure, the chat falls back to its own search.

const schema = z.object({
  question: z.string().trim().min(1).max(200),
  history: z.array(z.object({ from: z.enum(["bot", "me"]), text: z.string().max(2000) })).max(6),
});

const HELP = TOPICS.map((t) => `## ${t.category}\n${t.questions.map(([q, a]) => `Q: ${q}\nA: ${a}`).join("\n")}`).join("\n\n");
const RULES = `You are Arasso (أرصّو in Arabic), the assistant inside Rassa, a steel take-off and nesting app.
Answer only from the help text below, briefly, with numbered steps when useful.
Keep button and screen names in English exactly as written. If the help text does not cover it, say you don't know; never invent buttons, numbers or features.
The chat shows a "Show me" button under your reply that opens the page, so if asked to show or open a page, answer with the steps and never say you cannot show pages.
End every reply with one more line, "TOPIC: " followed by the exact name of the help topic below (the text after ##) that the question is about, or "none" for greetings and small talk, or "unknown" if the help text does not answer the question.

${HELP}`;

// per server instance: enough to stop one person using up the shared free quota by accident
const recent = new Map<string, number[]>();

export async function POST(req: NextRequest) {
  const user = (await auth())?.user;
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });

  const times = (recent.get(user.id) ?? []).filter((t) => Date.now() - t < 60_000);
  if (times.length >= 8) return NextResponse.json({ error: "Too many questions" }, { status: 429 });
  recent.set(user.id, [...times, Date.now()]);

  const { question, history } = parsed.data;
  // answers written on the admin page: the same question gets it as it is, with or without the AI
  const saved = await prisma.assistantAnswer.findMany({ orderBy: { updatedAt: "desc" }, take: 100 }).catch(() => []);
  const same = saved.find((s) => s.key === questionKey(question));
  if (same) return NextResponse.json({ answer: same.answer, category: "" });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return NextResponse.json({ error: "AI is not set up" }, { status: 503 });
  const extra = saved.length ? `\n\n## More answers\n${saved.map((s) => `Q: ${s.question}\nA: ${s.answer}`).join("\n")}` : "";
  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  // decided here from the letters typed, so earlier chat lines cannot change the reply's language
  const language = /\p{Script=Arabic}/u.test(question) ? "Egyptian Arabic" : "English";
  const rules = `${RULES}${extra}\n\nReply to the latest message in ${language} only, even if earlier messages use another language.`;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: rules }] },
        contents: [...history, { from: "me" as const, text: question }].map((m) => ({ role: m.from === "me" ? "user" : "model", parts: [{ text: m.text }] })),
      }),
      signal: AbortSignal.timeout(9_000),
    });
    if (!res.ok) {
      console.error("assistant AI failed", res.status, await res.text());
      return NextResponse.json({ error: "AI unavailable" }, { status: 503 });
    }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
    const answer = data.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("").replace(/\*\*/g, "").trim();
    // the last line names the topic, for "Show me"; it is not part of the reply
    const tag = /\n?\s*TOPIC:\s*(.*)\s*$/i.exec(answer ?? "");
    const text = tag ? answer!.slice(0, tag.index).trim() : answer;
    const category = TOPICS.find((t) => t.category.toLowerCase() === tag?.[1].trim().toLowerCase())?.category ?? "";
    if (text && tag?.[1].trim().toLowerCase() === "unknown") {
      await prisma.activityLog.create({ data: { userId: user.id, action: "NOT_HELPFUL", entity: "ASSISTANT", detail: question } }).catch(() => {});
    }
    return text ? NextResponse.json({ answer: text, category }) : NextResponse.json({ error: "Empty answer" }, { status: 503 });
  } catch (e) {
    console.error("assistant AI failed", e);
    return NextResponse.json({ error: "AI unavailable" }, { status: 503 });
  }
}
