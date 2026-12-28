import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/server/api/guard";
import { requireOwner } from "@/server/api/project-guard";
import { handle, readJson } from "@/server/api/estimation-route";
import { saveEstimateSchema } from "@/server/validators/estimation";
import { getEstimateView, saveEstimate } from "@/server/services/estimation.service";

type Ctx = { params: Promise<{ id: string }> };

// GET → the project's pricing sheet, created and synchronised with the Part List on the way.
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("pricing.view");
  if (res) return res;
  return handle(async () => {
    const { id } = await params;
    const denied = await requireOwner(id, session!.user.id);
    if (denied) return denied;
    return NextResponse.json(await getEstimateView(id, session!.user.id));
  });
}

// PUT → saves the editable inputs. Refused while APPROVED, or if someone else saved since the page loaded.
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { session, res } = await requirePermission("pricing.edit");
  if (res) return res;
  return handle(async () => {
    const { id } = await params;
    const denied = await requireOwner(id, session!.user.id);
    if (denied) return denied;
    const input = saveEstimateSchema.parse(await readJson(req));
    return NextResponse.json(await saveEstimate(id, input, session!.user.id));
  });
}
