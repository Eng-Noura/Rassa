import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { prisma } from "@/server/db/client";
import { requireProjectEdit, requireOwner } from "@/server/api/project-guard";
import { getWorkspace, getWorkspaceVersion, saveWorkspace, type WorkspaceKind } from "@/server/services/nesting-workspace.service";
import { getHistoryData, saveHistoryData } from "@/server/services/nesting-history.service";
import { onlyCurrent, splitRemovals } from "@/server/services/nest-link.service";

const kindOf = (v: unknown): WorkspaceKind | null => (v === "2D" || v === "1D" ? v : null);

// `projectId` = the workspace of a project; `historyId` = an entry of the signed-in user's nesting history.
export async function GET(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.view");
  if (res) return res;
  const projectId = req.nextUrl.searchParams.get("projectId");
  const historyId = req.nextUrl.searchParams.get("historyId");
  const kind = kindOf(req.nextUrl.searchParams.get("kind"));
  if ((!projectId && !historyId) || !kind) return NextResponse.json({ error: "projectId (or historyId) and kind are required" }, { status: 400 });
  if (historyId) {
    const h = await getHistoryData(session!.user.id, historyId, kind);
    if (h === undefined) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(h.data ? { data: h.data, updatedAt: h.updatedAt } : { data: null });
  }
  // ?versionOnly=1: a cheap poll so an open tab notices that the nest was changed from the BOQ
  const denied = await requireOwner(projectId, session!.user.id);
  if (denied) return denied;
  if (req.nextUrl.searchParams.get("versionOnly") === "1") return NextResponse.json({ version: await getWorkspaceVersion(projectId!, kind) });
  const ws = await getWorkspace(projectId!, kind);
  return NextResponse.json(ws ? { data: (await onlyCurrent(projectId!, kind, ws.dataJson)).data, updatedAt: ws.updatedAt, version: ws.version } : { data: null, version: null });
}

export async function PUT(req: NextRequest) {
  const { session, res } = await requirePermission("takeoff.edit");
  if (res) return res;
  const body = await req.json().catch(() => null);
  const kind = kindOf(body?.kind);
  const projectId = typeof body?.projectId === "string" && body.projectId ? body.projectId : null;
  const historyId = typeof body?.historyId === "string" && body.historyId ? body.historyId : null;
  if ((!projectId && !historyId) || !kind || body?.data == null) {
    return NextResponse.json({ error: "projectId (or historyId), kind and data are required" }, { status: 400 });
  }
  if (historyId) {
    // a history entry has no Part List behind it: the removal list is only meaningful for a project
    if (!(await saveHistoryData(session!.user.id, historyId, kind, splitRemovals(body.data).data))) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true, updatedAt: new Date().toISOString() });
  }
  const userId = session!.user.id;
  const locked = await requireProjectEdit(projectId, userId); // somebody else is editing this project: nothing is saved
  if (locked) return locked;
  const baseVersion = Number.isInteger(body?.baseVersion) ? (body.baseVersion as number) : undefined;
  // `removedIds` only marks rows the person removed; they leave the snapshot.
  // out-of-date copies of parts are never stored, whoever sends them (an old tab, "Restore my edits")
  const { data, dropped } = await onlyCurrent(projectId!, kind, splitRemovals(body.data).data);
  const saved = await saveWorkspace(projectId!, kind, data, userId, baseVersion);
  // 409: the nest changed on the server since this tab loaded it (e.g. a quantity synced from the BOQ)
  if (!saved.ok) {
    // say who wrote the newer copy: "Ahmed saved at 10:48" (or "you, in another tab / from the Part List")
    const by = saved.updatedById ? await prisma.user.findUnique({ where: { id: saved.updatedById }, select: { name: true } }) : null;
    return NextResponse.json({ error: "STALE", version: saved.version, by: by?.name ?? null, byMe: saved.updatedById === userId, at: saved.updatedAt }, { status: 409 });
  }

  // Two-way sync between the nest and the Part List is not ported to the new tables yet.
  return NextResponse.json({ ok: true, updatedAt: saved.updatedAt, version: saved.version, stale: dropped, deleted: 0, blocked: 0, updated: 0 });
}
