import { z } from "zod";
import { prisma } from "@/server/db/client";
import { BillingError, billingRoute } from "@/server/billing/service";
import { questionKey } from "@/components/layout/assistant-key";

// The app owner only: questions that got a 👎 or no answer, and the answers written for them. Who asked is never sent.

const failed = { entity: "ASSISTANT", action: "NOT_HELPFUL", detail: { not: null } };

export async function GET() {
  return billingRoute(async () => {
    const [rows, answers] = await Promise.all([
      prisma.activityLog.findMany({ where: failed, orderBy: { timestamp: "desc" }, take: 1000, select: { detail: true } }),
      prisma.assistantAnswer.findMany({ orderBy: { updatedAt: "desc" } }),
    ]);
    const done = new Set(answers.map((a) => a.key));
    const open = new Map<string, { question: string; count: number }>();
    for (const { detail } of rows) {
      const key = questionKey(detail!);
      if (!key || done.has(key)) continue;
      const seen = open.get(key);
      if (seen) seen.count++;
      else open.set(key, { question: detail!, count: 1 });
    }
    return { open: [...open.values()].sort((a, b) => b.count - a.count), answers };
  }, { admin: true });
}

const question = z.string().trim().min(1).max(200);
const save = z.object({ question, answer: z.string().trim().min(1).max(2000) });

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  return billingRoute(async () => {
    const parsed = save.safeParse(body);
    const key = parsed.success ? questionKey(parsed.data.question) : "";
    if (!parsed.success || !key) throw new BillingError("Write an answer (up to 2000 letters).");
    return prisma.assistantAnswer.upsert({ where: { key }, create: { key, ...parsed.data }, update: parsed.data });
  }, { admin: true });
}

/** Takes a saved answer away, or drops a question that needs none. */
export async function DELETE(req: Request) {
  const body = await req.json().catch(() => null);
  return billingRoute(async () => {
    const parsed = z.object({ question, saved: z.boolean() }).safeParse(body);
    if (!parsed.success) throw new BillingError("Invalid question");
    const key = questionKey(parsed.data.question);
    if (parsed.data.saved) return prisma.assistantAnswer.deleteMany({ where: { key } });
    const rows = await prisma.activityLog.findMany({ where: failed, select: { id: true, detail: true } });
    return prisma.activityLog.deleteMany({ where: { id: { in: rows.filter((r) => questionKey(r.detail!) === key).map((r) => r.id) } } });
  }, { admin: true });
}
