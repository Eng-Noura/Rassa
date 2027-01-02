"use client";
import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { call } from "./api";

type Stats = { subscribers: number; soon: { name: string; email: string; paidUntil: string }[]; soonDays: number; income: number; waiting: number };

export function BillingDashboard() {
  const [s, setS] = React.useState<Stats | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    const read = () => call<Stats>("/api/billing/admin/stats").then((d) => { setS(d); setError(""); }).catch((e: Error) => setError(e.message));
    void read();
    window.addEventListener("billing-changed", read); // after Confirm / Reject
    return () => window.removeEventListener("billing-changed", read);
  }, []);
  if (error) return <p className="text-destructive">{error}</p>;
  if (!s) return <p className="text-muted-foreground">Loading…</p>;
  const tiles: [string, string | number][] = [
    ["Subscribers", s.subscribers],
    [`Ending within ${s.soonDays} days`, s.soon.length],
    ["Confirmed income this month", `${s.income.toLocaleString("en-US")} EGP`],
    ["Receipts waiting", s.waiting],
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {tiles.map(([label, value]) => (
          <Card key={label}>
            <CardContent className="p-5">
              <p className="text-muted-foreground">{label}</p>
              <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      {s.soon.length > 0 && (
        <Card>
          <CardContent className="space-y-2 p-5">
            <p className="font-semibold">Ending soon</p>
            {s.soon.map((u) => (
              <div key={u.email} className="flex flex-wrap justify-between gap-2 border-t border-border pt-2">
                <span>{u.name} · {u.email}</span>
                <span className="text-muted-foreground">{new Date(u.paidUntil).toLocaleDateString("en-GB")}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
