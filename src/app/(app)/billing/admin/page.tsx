import { notFound } from "next/navigation";
import { auth } from "@/server/auth/config";
import { isBillingAdmin } from "@/server/billing/rules";
import { BillingAdminView } from "@/features/billing/admin-view";

export default async function BillingAdminPage() {
  if (!isBillingAdmin((await auth())?.user?.email)) notFound();
  return <BillingAdminView />;
}
