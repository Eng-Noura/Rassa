import { auth } from "@/server/auth/config";
import { can } from "@/server/rbac/permissions";
import { TakeoffShell } from "@/features/takeoff/takeoff-shell";

export default async function TakeoffLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  return <TakeoffShell showPricing={can(session?.user.role, "pricing.view")}>{children}</TakeoffShell>;
}
