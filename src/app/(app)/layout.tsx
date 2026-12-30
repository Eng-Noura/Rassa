import { redirect } from "next/navigation";
import { auth } from "@/server/auth/config";
import { AppShellServer } from "@/components/layout/app-shell-server";
import { FreeEndedDialog } from "@/features/billing/free-ended-dialog";
import { AssistantButton } from "@/components/layout/assistant-button";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = (await auth())?.user;
  if (!user) redirect("/login");
  return (
    <AppShellServer user={user}>
      {children}
      <AssistantButton />
      <FreeEndedDialog />
    </AppShellServer>
  );
}
