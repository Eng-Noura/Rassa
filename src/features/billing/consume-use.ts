import { toast } from "sonner";

/** Call before an Optimize run. False = don't run (no free runs left, or the server couldn't be reached). */
export async function consumeUse(): Promise<boolean> {
  try {
    const res = await fetch("/api/billing/use", { method: "POST" });
    if (res.ok) {
      const a = await res.json();
      if (!a.admin && !a.subscribed && a.freeLeft <= 5) toast.info(`Free runs left: ${a.freeLeft}`);
      return true;
    }
    if (res.status === 402) {
      toast.error("Your free runs are used up.", { duration: 15000, action: { label: "Subscribe", onClick: () => window.open("/billing", "_blank") } });
      return false;
    }
  } catch {}
  toast.error("Could not check your subscription. Please try again.");
  return false;
}
