import { toast } from "sonner";

/** Told to the pop-up in the middle of the screen (free-ended-dialog.tsx). */
export const FREE_ENDED = "rassa:free-ended";
const freeEnded = () => window.dispatchEvent(new Event(FREE_ENDED));

/** Call before an Optimize run. False = don't run (no free runs left, or the server couldn't be reached). */
export async function consumeUse(): Promise<boolean> {
  try {
    const res = await fetch("/api/billing/use", { method: "POST" });
    if (res.ok) {
      const a = await res.json();
      if (!a.admin && !a.subscribed && a.freeLeft <= 5) toast.info(`Free runs left: ${a.freeLeft}`);
      if (!a.admin && !a.subscribed && a.freeLeft === 0) freeEnded(); // that was the last free run
      return true;
    }
    if (res.status === 402) {
      freeEnded();
      return false;
    }
  } catch {}
  toast.error("Could not check your subscription. Please try again.");
  return false;
}
