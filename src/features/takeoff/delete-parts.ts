/**
 * Deletes parts from the project one after the other. One at a time on purpose: every delete also rewrites the saved
 * nests (version-checked), and parallel deletes collide there and can leave a deleted part's row behind.
 */
export async function deletePartsInOrder(ids: string[]) {
  const deleted: string[] = [];
  const undoIds: string[] = [];
  let error: string | null = null;
  for (const id of new Set(ids)) {
    const res = await fetch(`/api/takeoff/parts/${id}`, { method: "DELETE" }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as { undoId?: string | null; error?: unknown } | null | undefined;
    if (res?.ok || res?.status === 404) {
      deleted.push(id); // 404 = already gone
      if (body?.undoId) undoIds.push(body.undoId);
    } else error = typeof body?.error === "string" ? body.error : "Failed to delete the part";
  }
  return { deleted, undoIds, failed: new Set(ids).size - deleted.length, error };
}
