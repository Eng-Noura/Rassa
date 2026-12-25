import { prisma } from "@/server/db/client";
import { logActivity } from "./activity-log.service";
import { applyQuantityChanges } from "@/server/calc/nest-sync";

export type WorkspaceKind = "2D" | "1D";

// Phase 2 stop-gap: the tab's snapshot is kept whole in `nesting_workspaces.settings`, one row per project and kind.
// NestingItem / NestingResult are not used yet.
const SNAPSHOT = "default";
const dbKind = (kind: WorkspaceKind) => (kind === "2D" ? ("TWO_D" as const) : ("ONE_D" as const));
const keyOf = (projectId: string, kind: WorkspaceKind) => ({ projectId_kind_name: { projectId, kind: dbKind(kind), name: SNAPSHOT } });
const rowOf = (projectId: string, kind: WorkspaceKind) => ({ projectId, kind: dbKind(kind), name: SNAPSHOT });

const pad = (n: number) => String(n).padStart(2, "0");

/** Placeholder client used by every auto-created nesting project (Project.customerId is mandatory). */
async function getOrCreateUnassignedCustomer() {
  return prisma.customer.upsert({
    where: { code: "UNASSIGNED" },
    update: {},
    create: { code: "UNASSIGNED", name: "Unassigned (auto-created nests)" },
  });
}

/**
 * Creates an (empty) project for the nesting tabs. The client is the placeholder "Unassigned"
 * customer — Project.customerId is mandatory — and the user can change it later.
 *
 * `name` is what the user typed; without one the project is called "<user> — <date time>"
 * (`stamp` = the date/time as the USER sees it, sent by the browser).
 */
export async function createAutoNestingProject(userId: string, userName: string, stamp?: string, name?: string) {
  const customer = await getOrCreateUnassignedCustomer();
  const now = new Date();
  const label = (stamp && stamp.trim().slice(0, 40)) || `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())} ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
  const projectName = name?.trim() ? name.trim().slice(0, 120) : `${userName} — ${label}`;
  const base = `NEST-${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;

  // Project.number is unique: retry with a random suffix on the (very unlikely) clash.
  for (let attempt = 0; attempt < 5; attempt++) {
    const number = attempt === 0 ? base : `${base}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
    try {
      const project = await prisma.project.create({
        data: {
          number,
          name: projectName,
          description: "Created from the Nesting tabs.",
          customerId: customer.id,
          stage: "TENDERING",
          status: "UNDER_STUDY",
          createdById: userId,
        },
        select: { id: true, number: true, name: true },
      });
      await logActivity({ userId, action: "CREATE", entity: "PROJECT", entityId: project.id, detail: `${project.number} (nesting)` });
      return project;
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== "P2002" || attempt === 4) throw err;
    }
  }
  throw new Error("Could not create the project");
}

export async function getWorkspace(projectId: string, kind: WorkspaceKind) {
  const ws = await prisma.nestingWorkspace.findUnique({ where: keyOf(projectId, kind), select: { settings: true, updatedAt: true, version: true } });
  return ws ? { dataJson: ws.settings, updatedAt: ws.updatedAt, version: ws.version } : null;
}

export async function getWorkspaceVersion(projectId: string, kind: WorkspaceKind): Promise<number | null> {
  const ws = await prisma.nestingWorkspace.findUnique({ where: keyOf(projectId, kind), select: { version: true } });
  return ws?.version ?? null;
}

/** A refused save says when the newer copy was written (who wrote it is not stored by the new tables yet). */
export type SaveResult =
  | { ok: true; updatedAt: Date; version: number }
  | { ok: false; version: number; updatedAt: Date | null; updatedById: string | null };

/**
 * Saves a project workspace. With `baseVersion` (the version the caller last read) the save is refused when the
 * workspace has moved on since, instead of silently overwriting it. Every successful save bumps the version.
 */
export async function saveWorkspace(projectId: string, kind: WorkspaceKind, data: unknown, userId: string, baseVersion?: number): Promise<SaveResult> {
  const settings = data as object;
  if (baseVersion !== undefined) {
    const hit = await prisma.nestingWorkspace.updateMany({ where: { ...rowOf(projectId, kind), version: baseVersion }, data: { settings, version: { increment: 1 } } });
    const current = await prisma.nestingWorkspace.findUnique({ where: keyOf(projectId, kind), select: { version: true, updatedAt: true } });
    if (hit.count === 1) return { ok: true, updatedAt: current!.updatedAt, version: current!.version };
    if (current) return { ok: false, version: current.version, updatedAt: current.updatedAt, updatedById: null }; // exists but moved on
    // no row yet: fall through and create it
  }
  const ws = await prisma.nestingWorkspace.upsert({
    where: keyOf(projectId, kind),
    update: { settings, version: { increment: 1 } },
    create: { ...rowOf(projectId, kind), settings, createdById: userId },
    select: { updatedAt: true, version: true },
  });
  return { ok: true, updatedAt: ws.updatedAt, version: ws.version };
}

/**
 * Rewrites the project's 2D or 1D nest through `transform`. The write is conditional on the version that was read,
 * so it can never overwrite a browser save that landed in between. `transform` returns null when nothing changes.
 */
export async function mutateWorkspace(projectId: string, kind: WorkspaceKind, _userId: string, transform: (data: unknown) => unknown | null): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ws = await prisma.nestingWorkspace.findUnique({ where: keyOf(projectId, kind), select: { settings: true, version: true } });
    if (!ws) return false;
    const next = transform(ws.settings);
    if (next === null) return false;
    const hit = await prisma.nestingWorkspace.updateMany({ where: { ...rowOf(projectId, kind), version: ws.version }, data: { settings: next as object, version: { increment: 1 } } });
    if (hit.count === 1) return true;
  }
  throw new Error("The nest was being saved at the same time — try again");
}

/** Writes quantities into the project's 2D or 1D nest; returns the nest part ids that were changed. */
export async function pushQuantitiesToNest(projectId: string, changes: { nestPartId: number; qty: number }[], userId: string, kind: WorkspaceKind = "2D"): Promise<number[]> {
  let applied: number[] = [];
  const written = await mutateWorkspace(projectId, kind, userId, (data) => {
    const r = applyQuantityChanges(data, changes, kind);
    applied = r.applied;
    return applied.length ? r.data : null;
  });
  return written ? applied : [];
}
