"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { ColumnDef } from "@tanstack/react-table";
import { Plus, Pencil, Trash2, FolderKanban, Copy, FolderOpen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DataTable } from "@/components/shared/data-table";
import { SearchBar } from "@/components/shared/search-bar";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { useActiveProject } from "@/components/layout/active-project";
import { formatDate } from "@/lib/utils";
import type { ProjectRow } from "./types";

export function ProjectsView({ canCreate, canEdit, canDelete }: { canCreate: boolean; canEdit: boolean; canDelete: boolean }) {
  const router = useRouter();
  const { setActiveProjectId } = useActiveProject();
  const [projects, setProjects] = React.useState<ProjectRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [search, setSearch] = React.useState("");
  const [naming, setNaming] = React.useState<{ project: ProjectRow | null } | null>(null);
  const [name, setName] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<ProjectRow | null>(null);
  const [deleteLoading, setDeleteLoading] = React.useState(false);
  const [duplicating, setDuplicating] = React.useState<ProjectRow | null>(null);
  const [dupName, setDupName] = React.useState("");
  const [dupLoading, setDupLoading] = React.useState(false);

  const load = React.useCallback(async () => {
    const res = await fetch("/api/projects");
    if (res.ok) setProjects(await res.json());
    else toast.error("Failed to load projects");
    setLoading(false);
  }, []);

  React.useEffect(() => { load(); }, [load]);

  const q = search.toLowerCase();
  const filtered = projects.filter((p) => p.name.toLowerCase().includes(q) || p.number.toLowerCase().includes(q) || p.createdBy.name.toLowerCase().includes(q));

  function open(id: string) {
    setActiveProjectId(id);
    router.push("/takeoff");
  }

  /** New project (name only) or rename. */
  async function handleSaveName() {
    if (!naming || name.trim().length < 2) return;
    setSaving(true);
    const res = await fetch(naming.project ? `/api/projects/${naming.project.id}` : "/api/projects", {
      method: naming.project ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    });
    setSaving(false);
    if (!res.ok) { toast.error("Failed to save the project"); return; }
    setNaming(null);
    // a full reload so the sidebar's project picker shows the change too
    window.location.reload();
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeleteLoading(true);
    const res = await fetch(`/api/projects/${deleting.id}`, { method: "DELETE" });
    setDeleteLoading(false);
    if (!res.ok) { toast.error("Failed to delete project"); return; }
    setDeleting(null);
    window.location.reload();
  }

  async function handleDuplicate() {
    if (!duplicating || dupName.trim().length < 2) return;
    setDupLoading(true);
    const res = await fetch(`/api/projects/${duplicating.id}/duplicate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: dupName.trim() }),
    });
    setDupLoading(false);
    if (!res.ok) { toast.error("Failed to duplicate project"); return; }
    toast.success("Project duplicated");
    setDuplicating(null);
    window.location.reload();
  }

  const columns: ColumnDef<ProjectRow>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => (
        <button type="button" onClick={() => open(row.original.id)} className="text-left font-medium text-primary hover:underline">
          {row.original.name}
        </button>
      ),
    },
    { accessorKey: "number", header: "Project #" },
    { id: "owner", header: "Account", cell: ({ row }) => row.original.createdBy.name },
    { id: "created", header: "Created", cell: ({ row }) => formatDate(row.original.createdAt) },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="icon" title="Open" onClick={() => open(row.original.id)}><FolderOpen className="h-4 w-4" /></Button>
          {canEdit && <Button variant="ghost" size="icon" title="Rename" onClick={() => { setNaming({ project: row.original }); setName(row.original.name); }}><Pencil className="h-4 w-4" /></Button>}
          {canCreate && <Button variant="ghost" size="icon" title="Duplicate" onClick={() => { setDuplicating(row.original); setDupName(`${row.original.name} (copy)`); }}><Copy className="h-4 w-4" /></Button>}
          {canDelete && <Button variant="ghost" size="icon" title="Delete" className="text-destructive" onClick={() => setDeleting(row.original)}><Trash2 className="h-4 w-4" /></Button>}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchBar value={search} onChange={setSearch} placeholder="Search projects…" />
        {canCreate && <Button onClick={() => { setNaming({ project: null }); setName(""); }}><Plus className="h-4 w-4" /> New Project</Button>}
      </div>

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-10 text-center text-sm text-muted-foreground">Loading projects…</div>
      ) : filtered.length === 0 ? (
        <EmptyState icon={<FolderKanban className="h-5 w-5" />} title="No projects" description="Create a project to get started." />
      ) : (
        <DataTable columns={columns} data={filtered} pageSize={10} />
      )}

      <Dialog open={!!naming} onOpenChange={(v) => !v && setNaming(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{naming?.project ? "Rename project" : "New project"}</DialogTitle></DialogHeader>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name" autoFocus
            onKeyDown={(e) => { if (e.key === "Enter") handleSaveName(); }} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setNaming(null)}>Cancel</Button>
            <Button onClick={handleSaveName} disabled={saving || name.trim().length < 2}>{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!duplicating} onOpenChange={(v) => !v && setDuplicating(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Duplicate project</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            Creates an independent copy of &quot;{duplicating?.name}&quot; (Part List and nests). Changes in one never affect the other.
          </p>
          <Input value={dupName} onChange={(e) => setDupName(e.target.value)} placeholder="New project name" autoFocus
            onKeyDown={(e) => { if (e.key === "Enter") handleDuplicate(); }} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDuplicating(null)}>Cancel</Button>
            <Button onClick={handleDuplicate} disabled={dupLoading || dupName.trim().length < 2}>{dupLoading ? "Duplicating…" : "Duplicate"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title="Delete this project?"
        description={`"${deleting?.name}", its Part List and its nests will be permanently removed.`}
        onConfirm={handleDelete}
        loading={deleteLoading}
      />
    </div>
  );
}
