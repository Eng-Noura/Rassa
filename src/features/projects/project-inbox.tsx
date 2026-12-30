"use client";
// Projects other people sent: accept or reject. Rejected ones are kept in their own tab.
import * as React from "react";
import { Inbox } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Item { id: string; fromName: string; projectName: string; projectNumber: string; status: "PENDING" | "REJECTED"; createdAt: string }

export function ProjectInbox() {
  const [items, setItems] = React.useState<Item[]>([]);
  const [open, setOpen] = React.useState(false);
  const [tab, setTab] = React.useState<Item["status"]>("PENDING");
  const [busy, setBusy] = React.useState(false);

  const load = React.useCallback(() => {
    fetch("/api/inbox").then((r) => (r.ok ? r.json() : [])).then(setItems).catch(() => {});
  }, []);
  React.useEffect(() => { load(); }, [load]);

  async function answer(id: string, action: "accept" | "reject") {
    setBusy(true);
    const res = await fetch(`/api/inbox/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) }).catch(() => null);
    setBusy(false);
    if (!res?.ok) { toast.error((await res?.json().catch(() => null))?.error ?? "Something went wrong"); load(); return; }
    if (action === "accept") { toast.success("Project added to your projects"); window.location.reload(); return; }
    load();
  }

  const pending = items.filter((i) => i.status === "PENDING").length;
  const shown = items.filter((i) => i.status === tab);
  return (
    <>
      <Button variant="outline" onClick={() => { load(); setOpen(true); }}>
        <Inbox className="h-4 w-4" /> Inbox
        {pending > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">{pending}</span>}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Inbox</DialogTitle></DialogHeader>
          <div className="flex gap-1">
            {(["PENDING", "REJECTED"] as const).map((t) => (
              <Button key={t} size="sm" variant={tab === t ? "default" : "outline"} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {t === "PENDING" ? "New" : "Rejected"} ({items.filter((i) => i.status === t).length})
              </Button>
            ))}
          </div>
          {!shown.length && <p className="py-6 text-center text-sm text-muted-foreground">Nothing here.</p>}
          {shown.map((i) => (
            <div key={i.id} className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{i.projectName}</p>
                <p className="text-xs text-muted-foreground">{i.projectNumber}, from {i.fromName}, {new Date(i.createdAt).toLocaleDateString("en-GB")}</p>
              </div>
              <Button size="sm" disabled={busy} onClick={() => answer(i.id, "accept")}>Accept</Button>
              {i.status === "PENDING" && <Button size="sm" variant="outline" disabled={busy} onClick={() => answer(i.id, "reject")}>Reject</Button>}
            </div>
          ))}
        </DialogContent>
      </Dialog>
    </>
  );
}
