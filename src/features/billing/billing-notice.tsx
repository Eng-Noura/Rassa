"use client";
import * as React from "react";
import Link from "next/link";
import { call } from "./api";

type N = { notice: string | null; graceRuns: number; graceUntil: string | null; subscribed: boolean };

/** Shown on every page after a payment was not accepted: why, and what is left before the account stops. */
export function BillingNotice({ path }: { path: string }) {
  const [n, setN] = React.useState<N | null>(null);
  React.useEffect(() => { call<N>("/api/billing").then(setN).catch(() => {}); }, [path]);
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
