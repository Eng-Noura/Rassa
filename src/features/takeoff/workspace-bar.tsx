"use client";
import * as React from "react";
import { toast } from "sonner";
import { FolderKanban, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useTakeoffProject } from "./project-context";
import { NEW_PROJECT_EVENT } from "./project-gate";

const errMsg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong");

/** The form inside the name window — mounted fresh every time the window opens, so it starts from `initial`. */
function NameForm({
  title, description, label, initial, confirmLabel, onSubmit, onClose,
}: {
  title: string;
  description?: string;
  label: string;
  initial: string;
  confirmLabel: string;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);

  async function submit() {
    const clean = name.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      await onSubmit(clean);
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="ws-name">{label}</Label>
        <Input
          id="ws-name"
          autoFocus
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void submit(); }}
        />
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button onClick={() => void submit()} disabled={busy || !name.trim()}>{busy ? "Please wait…" : confirmLabel}</Button>
      </DialogFooter>
    </>
  );
}

/** A small "type a name" window, used for New project / Rename. */
function NameDialog({
  open, onOpenChange, ...form
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  label: string;
  initial: string;
  confirmLabel: string;
  onSubmit: (name: string) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <NameForm {...form} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

type Prompt =
  | { kind: "newProject" }
  | { kind: "renameProject"; id: string; name: string }
  | null;

/** The bar above the Takeoff tabs: create / rename / delete the active project. */
export function WorkspaceBar() {
  const { projects, projectId, createProject, renameProject, deleteProject } = useTakeoffProject();
  const [prompt, setPrompt] = React.useState<Prompt>(null);
  const [confirm, setConfirm] = React.useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  // the empty page shown when no project is open has its own "New project" button
  React.useEffect(() => {
    const open = () => setPrompt({ kind: "newProject" });
    window.addEventListener(NEW_PROJECT_EVENT, open);
    return () => window.removeEventListener(NEW_PROJECT_EVENT, open);
  }, []);

  const project = projects.find((p) => p.id === projectId);

  async function submitPrompt(name: string) {
    if (!prompt) return;
    if (prompt.kind === "newProject") {
      const p = await createProject(name);
      toast.success(`Project “${p.name}” created`);
    } else {
      await renameProject(prompt.id, name);
      toast.success("Project renamed");
    }
  }

  async function runConfirm() {
    if (!confirm) return;
    setDeleting(true);
    try {
      await deleteProject(confirm.id);
      toast.success("Deleted");
      setConfirm(null);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setDeleting(false);
    }
  }

  const promptCfg = !prompt
    ? null
    : prompt.kind === "newProject"
      ? { title: "New project", description: "Creates an empty project and opens it. Its client can be set later.", label: "Project name", initial: "", confirmLabel: "Create project" }
      : { title: "Rename project", description: undefined, label: "Project name", initial: prompt.name, confirmLabel: "Rename" };

  return (
    <div className="space-y-2 rounded-xl border border-border bg-card p-3 shadow-sm">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 items-end gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FolderKanban className="h-5 w-5" />
          </div>
          <div className="min-w-64">
            <p className="mb-0.5 block text-[11px] font-medium text-muted-foreground">Project</p>
            <p className="truncate text-sm font-semibold" title={project ? project.name : undefined}>
              {project ? `${project.number} — ${project.name}` : "None — pick one in the sidebar"}
            </p>
          </div>
          {project && (
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" title="Rename project" aria-label="Rename project" onClick={() => setPrompt({ kind: "renameProject", id: project.id, name: project.name })}>
                <Pencil />
              </Button>
              <Button size="icon" variant="ghost" title="Delete project" aria-label="Delete project" onClick={() => setConfirm({ id: project.id, name: project.name })}>
                <Trash2 className="text-destructive" />
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => setPrompt({ kind: "newProject" })}>
            <FolderPlus /> New project
          </Button>
        </div>
      </div>

      {promptCfg && (
        <NameDialog
          open={!!prompt}
          onOpenChange={(v) => { if (!v) setPrompt(null); }}
          title={promptCfg.title}
          description={promptCfg.description}
          label={promptCfg.label}
          initial={promptCfg.initial}
          confirmLabel={promptCfg.confirmLabel}
          onSubmit={submitPrompt}
        />
      )}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => { if (!v && !deleting) setConfirm(null); }}
        title={`Delete project “${confirm?.name ?? ""}”?`}
        description="This permanently deletes the project and everything in it (documents, takeoff parts, nesting results). It cannot be undone."
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={() => void runConfirm()}
      />
    </div>
  );
}
