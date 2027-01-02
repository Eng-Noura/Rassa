"use client";
import * as React from "react";
import Link from "next/link";
import { MessageSquareText, Tag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { call } from "./api";

type Status = {
  admin: boolean; subscribed: boolean; freeLeft: number; paidUntil: string | null; price: number; paymentInstructions: string;
  requests: { id: string; amountEgp: number; status: string; createdAt: string; activatedAt: string | null; rejectReason: string | null; coupon: { code: string } | null }[];
};

export function BillingView() {
  const [s, setS] = React.useState<Status | null>(null);
  const [code, setCode] = React.useState("");
  const [applied, setApplied] = React.useState<{ code: string; amountEgp: number } | null>(null);
  const [reference, setReference] = React.useState("");
  const [method, setMethod] = React.useState("InstaPay");
  const [receipt, setReceipt] = React.useState<File | null>(null);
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
  const waiting = s.requests.find((r) => r.status === "PENDING");
  const pending = !!waiting;
  return (
    <div className="relative min-h-full">
      {/* the steel frame behind the page, faded into the corner */}
      <div aria-hidden className="pointer-events-none absolute -bottom-6 right-0 h-[60%] w-[55%] bg-[url('/sidebar-bg.webp')] bg-cover bg-bottom opacity-[0.12] mix-blend-multiply [mask-image:linear-gradient(to_top_left,black_35%,transparent_75%)]" />
      <div className="relative mx-auto max-w-5xl space-y-4">
      <section className="flex flex-col items-center gap-6 rounded-3xl border border-border bg-card/90 p-6 shadow-lg shadow-primary/5 md:flex-row md:gap-10 md:p-8">
        <div className="flex shrink-0 items-center justify-center rounded-full bg-primary/[0.06] p-4 md:w-72">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/billing/plan.webp" alt="" width={640} height={441} className="w-56 md:w-64" />
        </div>
        <div className="w-full min-w-0 border-t border-border pt-5 text-center md:border-l md:border-t-0 md:pl-10 md:pt-0 md:text-left">
          <h2 className="text-3xl font-bold tracking-tight text-foreground md:text-4xl">Your plan</h2>
          <p className="mt-3 text-base text-muted-foreground md:text-lg">
            {s.admin ? "Billing manager: full access, no charge." : s.subscribed ? `Subscribed until ${new Date(s.paidUntil!).toLocaleDateString("en-GB")}.` : `Free runs left: ${s.freeLeft}. After that: ${s.price} EGP per month.`}
          </p>
          {s.admin && (
            <div className="mt-5 flex flex-wrap justify-center gap-4 md:justify-start">
              <Button asChild size="lg" className="rounded-xl"><Link href="/billing/admin"><Tag className="h-4 w-4" /> Manage coupons and payments</Link></Button>
              <Button asChild size="lg" variant="outline" className="rounded-xl border-primary text-primary"><Link href="/billing/admin/assistant"><MessageSquareText className="h-4 w-4" /> Assistant questions</Link></Button>
            </div>
          )}
        </div>
      </section>

      {!s.admin && (
        <Card>
          <CardHeader><CardTitle className="text-base">{s.subscribed ? "Renew for another month" : "Subscribe for one month"}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {pending ? <p>{waiting.activatedAt ? "Your subscription is on. We are confirming your transfer." : "Your payment is waiting for confirmation."}</p> : (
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
                    <div className="flex gap-2">
                      {["InstaPay", "Mobile wallet"].map((m) => (
                        <Button key={m} type="button" variant={method === m ? "default" : "outline"} aria-pressed={method === m} onClick={() => setMethod(m)}>{m}</Button>
                      ))}
                    </div>
                    <p className="whitespace-pre-line">{s.paymentInstructions || "Payment details have not been added yet."}</p>
                    <Input placeholder="Transfer reference number" value={reference} onChange={(e) => setReference(e.target.value)} />
                    <label className="block space-y-1">
                      <span>Picture of the receipt</span>
                      <Input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
                    </label>
                  </>
                )}
                <Button className="w-full" disabled={busy || (amount > 0 && (reference.trim().length < 4 || !receipt))}
                  onClick={() => run(async () => {
                    const body = new FormData();
                    body.append("code", applied?.code ?? "");
                    body.append("reference", reference);
                    body.append("method", method);
                    if (amount > 0 && receipt) {
                      body.append("receipt", receipt);
                      // free on-device reading; if it fails the payment simply waits for confirmation
                      try {
                        const { recognize } = await import("tesseract.js");
                        body.append("ocr", (await recognize(receipt, "eng")).data.text);
                      } catch {}
                    }
                    const res = await fetch("/api/billing/request", { method: "POST", body });
                    const made = await res.json().catch(() => null);
                    if (!res.ok) throw new Error(made?.error ?? "Something went wrong");
                    toast.success(amount === 0 || made?.activatedAt ? "Your subscription is active." : "Sent. You will be activated after the payment is confirmed.");
                    setReceipt(null);
                    setCode(""); setApplied(null); setReference("");
                    await load();
                  })}>
                  {busy ? "Checking…" : amount > 0 ? "I have paid" : "Activate"}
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
              <p key={r.id}>{new Date(r.createdAt).toLocaleDateString("en-GB")} · {r.amountEgp} EGP{r.coupon ? ` · ${r.coupon.code}` : ""} · {r.status.toLowerCase()}{r.rejectReason ? `: ${r.rejectReason}` : ""}</p>
            ))}
          </CardContent>
        </Card>
      )}
      </div>
    </div>
  );
}
