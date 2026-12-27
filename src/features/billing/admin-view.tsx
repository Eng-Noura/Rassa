"use client";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { call } from "./api";

type Coupon = { id: string; code: string; kind: "PERCENT" | "AMOUNT"; value: number; maxUses: number | null; expiresAt: string | null; active: boolean; _count: { requests: number } };
type Payment = { id: string; amountEgp: number; reference: string; createdAt: string; user: { name: string; email: string }; coupon: { code: string } | null };
const empty = { code: "", kind: "PERCENT", value: "", maxUses: "", expiresAt: "" };

export function BillingAdminView() {
  const [coupons, setCoupons] = React.useState<Coupon[]>([]);
  const [payments, setPayments] = React.useState<Payment[]>([]);
  const [f, setF] = React.useState(empty);
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(async () => {
    setCoupons(await call("/api/billing/admin/coupons"));
    setPayments(await call("/api/billing/admin/payments"));
  }, []);
  React.useEffect(() => { load().catch((e) => toast.error(e.message)); }, [load]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    try { await fn(); await load(); } catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  }
  const set = (k: keyof typeof empty) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF((v) => ({ ...v, [k]: e.target.value }));

  return (
    <div className="mx-auto max-w-3xl space-y-4 text-sm">
      <Card>
        <CardHeader><CardTitle className="text-base">Payments to confirm ({payments.length})</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {!payments.length && <p className="text-muted-foreground">Nothing waiting.</p>}
          {payments.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <div>
                <p className="font-medium">{p.user.name} · {p.user.email}</p>
                <p className="text-muted-foreground">{p.amountEgp} EGP{p.coupon ? ` (${p.coupon.code})` : ""} · ref: {p.reference} · {new Date(p.createdAt).toLocaleString("en-GB")}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" disabled={busy} onClick={() => run(() => call(`/api/billing/admin/payments/${p.id}`, "PATCH", { approve: true }))}>Confirm</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => call(`/api/billing/admin/payments/${p.id}`, "PATCH", { approve: false }))}>Reject</Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">New coupon</CardTitle></CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2">
          <Input placeholder="Code, e.g. WELCOME20" value={f.code} onChange={set("code")} />
          <select className="h-9 rounded-lg border border-input bg-card px-3" value={f.kind} onChange={set("kind")}>
            <option value="PERCENT">Percent off (%)</option>
            <option value="AMOUNT">Amount off (EGP)</option>
          </select>
          <Input type="number" min={1} placeholder="Discount value" value={f.value} onChange={set("value")} />
          <Input type="number" min={1} placeholder="Max uses (empty = no limit)" value={f.maxUses} onChange={set("maxUses")} />
          <label className="flex items-center gap-2">Last day<Input type="date" value={f.expiresAt} onChange={set("expiresAt")} /></label>
          <Button disabled={busy || !f.code || !f.value} onClick={() => run(async () => {
            await call("/api/billing/admin/coupons", "POST", {
              code: f.code, kind: f.kind, value: Number(f.value),
              maxUses: f.maxUses ? Number(f.maxUses) : null,
              expiresAt: f.expiresAt ? new Date(`${f.expiresAt}T23:59:59`).toISOString() : null,
            });
            setF(empty);
          })}>Add coupon</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Coupons</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!coupons.length && <p className="text-muted-foreground">No coupons yet.</p>}
          {coupons.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
              <p className={c.active ? "" : "text-muted-foreground line-through"}>
                <b>{c.code}</b> · {c.value}{c.kind === "PERCENT" ? "%" : " EGP"} off · used {c._count.requests}{c.maxUses ? `/${c.maxUses}` : ""}
                {c.expiresAt ? ` · until ${new Date(c.expiresAt).toLocaleDateString("en-GB")}` : ""}
              </p>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => call(`/api/billing/admin/coupons/${c.id}`, "PATCH", { active: !c.active }))}>{c.active ? "Stop" : "Start"}</Button>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
