import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/server/auth/config";
import { prisma } from "@/server/db/client";

const schema = z.object({ question: z.string().min(1).max(200), helpful: z.boolean() });

// 👍 / 👎 on an answer, kept in activity_logs (entity "ASSISTANT") so no new table is needed.
export async function POST(req: NextRequest) {
  const user = (await auth())?.user;
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid" }, { status: 400 });
  await prisma.activityLog.create({
    data: { userId: user.id, action: parsed.data.helpful ? "HELPFUL" : "NOT_HELPFUL", entity: "ASSISTANT", detail: parsed.data.question },
  });
  return NextResponse.json({ ok: true });
}
