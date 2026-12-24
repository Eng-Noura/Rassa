import { prisma } from "@/server/db/client";

/**
 * A duplicated project shares the stored blob of its source files. Call this AFTER deleting a SourceFile row:
 * the blob is removed only when no row in any project still points at it. Part geometry is not affected.
 */
export async function deleteBlobIfUnreferenced(storagePath: string, deleteBlob: (path: string) => Promise<unknown>): Promise<boolean> {
  if ((await prisma.sourceFile.count({ where: { storagePath } })) > 0) return false;
  await deleteBlob(storagePath);
  return true;
}
