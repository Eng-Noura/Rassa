// Part List -> nests (2D and 1D), one way only. The Part List is the single source of a part's name, specs and
// quantity; a nest row points at its part by `partId` (TakeoffPart.id). Nothing in this file creates, edits or deletes
// a Part: a quantity typed into a nest is reported as out of date and replaced by the Part List's value on sync.

import { nestRowStates, overlayRows, type LinkedSpec, type NestRowState } from "@/server/calc/nest-link";
import type { NestKind } from "@/server/calc/nest-sync";
import { getWorkspace, mutateWorkspace } from "./nesting-workspace.service";
import { loadSpecs } from "./nest-link.service";
import { logActivity } from "./activity-log.service";

export interface NestSyncItem extends NestRowState {
  kind: NestKind;
}

export interface NestSyncReport {
  hasNest: boolean;
  summary: Record<NestRowState["status"], number>;
  items: NestSyncItem[];
  /** out-of-date nest rows brought up to date by this call */
  pushed: number;
}

const KINDS: NestKind[] = ["2D", "1D"];

async function report(projectId: string, specs: LinkedSpec[]): Promise<NestSyncReport> {
  const summary = { linked: 0, outdated: 0, orphan: 0, unlinked: 0 };
  const items: NestSyncItem[] = [];
  let hasNest = false;
  for (const kind of KINDS) {
    const ws = await getWorkspace(projectId, kind);
    if (!ws) continue;
    hasNest = true;
    for (const state of nestRowStates(ws.dataJson, kind, specs)) {
      summary[state.status] += 1;
      items.push({ ...state, kind });
    }
  }
  return { hasNest, summary, items, pushed: 0 };
}

/** What is out of step, for the 2D and the 1D nest together (nothing is written). */
export async function getNestSyncStatus(projectId: string): Promise<NestSyncReport> {
  return report(projectId, await loadSpecs(projectId));
}

/** Writes the Part List's values into both nests (version-checked, so a tab's autosave is never overwritten). */
export async function applyNestSync(projectId: string, userId: string): Promise<NestSyncReport> {
  const specs = await loadSpecs(projectId);
  const before = await report(projectId, specs);
  let written = false;
  for (const kind of KINDS) {
    const changed = await mutateWorkspace(projectId, kind, userId, (data) => {
      const r = overlayRows(data, kind, specs);
      return r.changed ? r.data : null;
    });
    written ||= changed;
  }
  if (!written) return before;
  const after = await report(projectId, specs);
  const pushed = before.summary.outdated - after.summary.outdated;
  await logActivity({
    userId, action: "UPDATE", entity: "NESTING_RUN", entityId: projectId, projectId,
    detail: `Nest sync: the nest was updated from the Part List (${pushed} quantities)`,
  });
  return { ...after, pushed };
}
