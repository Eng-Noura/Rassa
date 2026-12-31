import { notFound } from "next/navigation";
import { auth } from "@/server/auth/config";
import { isBillingAdmin } from "@/server/billing/rules";
import { AssistantAdminView } from "@/features/assistant/admin-view";

export default async function AssistantAdminPage() {
  if (!isBillingAdmin((await auth())?.user?.email)) notFound();
  return <AssistantAdminView />;
}
