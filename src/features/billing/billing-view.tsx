"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { call } from "./api";

type Status = {
  admin: boolean; subscribed: boolean; freeLeft: number; paidUntil: string | null; price: number; paymentInstructions: string;
  requests: { id: string; amountEgp: number; status: string; createdAt: string; coupon: { code: string } | null }[];
};

export function BillingView() {
  const [s, setS] = React.useState<Status | null>(null);
  const [code, setCode] = React.useState("");
  const [applied, setApplied] = React.useState<{ code: string; amountEgp: number } | null>(null);
  const [reference, setReference] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => call<Status>("/api/billing").then(setS).catch((e) => toast.error(e.message)), []);
  React.useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  }
  if (!s) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const amount = applied?.amountEgp ?? s.price;
  const pending = s.requests.some((r) => r.status === "PENDING");
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Card>
        <CardHeader><CardTitle className="text-base">Your plan</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            {s.admin ? "Billing manager: full access, no charge." : s.subscribed ? `Subscribed until ${new Date(s.paidUntil!).toLocaleDateString("en-GB")}.` : `Free runs left: ${s.freeLeft}. After that: ${s.price} EGP per month.`}
          </p>
          {s.admin && <Button asChild><Link href="/billing/admin">Manage coupons and payments</Link></Button>}
          {s.admin && <Button asChild variant="outline"><Link href="/billing/admin/assistant">Assistant questions</Link></Button>}
        </CardContent>
      </Card>

      {!s.admin && (
        <Card>
          <CardHeader><CardTitle className="text-base">{s.subscribed ? "Renew for another month" : "Subscribe for one month"}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {pending ? <p>Your payment is waiting for confirmation.</p> : (
              <>
                <div className="flex gap-2">
                  <Input placeholder="Coupon code" value={code} onChange={(e) => { setCode(e.target.value); setApplied(null); }} />
                  <Button variant="outline" disabled={busy || !code.trim()} onClick={() => run(async () => setApplied(await call("/api/billing/quote", "POST", { code })))}>Apply</Button>
                </div>
                <p className="text-lg font-semibold">
                  {applied && <span className="mr-2 text-muted-foreground line-through">{s.price}</span>}{amount} EGP
                </p>
                {amount > 0 && (
                  <>
                    <p className="whitespace-pre-line">{s.paymentInstructions || "Payment details have not been added yet."}</p>
                    <Input placeholder="Transfer reference number" value={reference} onChange={(e) => setReference(e.target.value)} />
                  </>
                )}
                <Button className="w-full" disabled={busy || (amount > 0 && reference.trim().length < 4)}
                  onClick={() => run(async () => {
                    await call("/api/billing/request", "POST", { code: applied?.code ?? "", reference });
                    toast.success(amount > 0 ? "Sent. You will be activated after the payment is confirmed." : "Your subscription is active.");
                    setCode(""); setApplied(null); setReference("");
                    await load();
                  })}>
                  {amount > 0 ? "I have paid" : "Activate"}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {s.requests.length > 0 && (
        <Card>
          <CardHeader><CardTitle className="text-base">History</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {s.requests.map((r) => (
              <p key={r.id}>{new Date(r.createdAt).toLocaleDateString("en-GB")} · {r.amountEgp} EGP{r.coupon ? ` · ${r.coupon.code}` : ""} · {r.status.toLowerCase()}</p>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
