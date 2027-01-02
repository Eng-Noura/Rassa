"use client";
import * as React from "react";
import Link from "next/link";
import { call } from "./api";

type N = { notice: string | null; graceRuns: number; graceUntil: string | null; subscribed: boolean; admin: boolean; paidUntil: string | null };

/** Shown on every page: a payment that was not accepted, or a subscription that ends within 7 days. */
export function BillingNotice({ path }: { path: string }) {
  const [n, setN] = React.useState<N | null>(null);
  React.useEffect(() => { call<N>("/api/billing").then(setN).catch(() => {}); }, [path]);
  const days = n?.subscribed && !n.admin && n.paidUntil ? Math.ceil((new Date(n.paidUntil).getTime() - Date.now()) / 86_400_000) : null;
  if (n && !n.notice && days !== null && days <= 7) {
    return (
      <div role="status" dir="auto" className="rounded-xl border border-amber-500/50 bg-amber-500/10 px-4 py-3 text-sm text-foreground">
        <p className="font-semibold">Your subscription ends on {new Date(n.paidUntil!).toLocaleDateString("en-GB")} ({days === 1 ? "1 day" : `${days} days`} left).</p>
        <p><Link href="/billing" className="font-semibold underline">Renew now</Link>. Paying early loses nothing: the new month starts when this one ends.</p>
      </div>
    );
  }
  if (!n?.notice) return null;
  return (
    <div role="alert" className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive">
      <p className="font-semibold">Your subscription payment was not accepted: {n.notice}</p>
      <p>
        {n.subscribed ? "Your earlier paid period is still running. " : n.graceRuns > 0 ? `You have ${n.graceRuns} run(s) left, until ${new Date(n.graceUntil!).toLocaleString("en-GB")}. ` : ""}
        <Link href="/billing" className="font-semibold underline">Send the payment again</Link>
      </p>
    </div>
  );
}
