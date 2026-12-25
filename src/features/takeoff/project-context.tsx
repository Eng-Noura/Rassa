"use client";
import * as React from "react";
import { useActiveProject } from "@/components/layout/active-project";
import type { ProjectOption } from "./types";
import { localStamp } from "./local-stamp";

interface TakeoffProjectContextValue {
  projects: ProjectOption[];
  /** The selected project ("" = none). */
  projectId: string;
  setProjectId: (id: string) => void;
  loadingProjects: boolean;
  /** Part ids the user sent from Part List, waiting to be imported by the DXF Nesting tab. */
  nestingQueue: string[];
  /** Same, for the 1D tool (non-plate parts: hot rolled, pipe, ...). */
  nestingQueue1D: string[];
  queueForNesting: (partIds: string[], kind?: "1D" | "2D") => void;
  clearNestingQueue: () => void;
  clearNestingQueue1D: () => void;

  /** What the Nesting tabs auto-save into: the project id ("" = none). */
  workspaceId: string;
  /** Display name of that project. */
  workspaceLabel: string;

  /** Creates an empty project with the given name and opens it. */
  createProject: (name: string) => Promise<ProjectOption>;
  renameProject: (id: string, name: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
}

const TakeoffProjectContext = React.createContext<TakeoffProjectContextValue | null>(null);

async function api<T>(url: string, init?: RequestInit, errors: Record<number, string> = {}): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const fallback = res.status === 403 ? "You are not allowed to do that" : res.status === 404 ? "Not found — it may have been deleted" : "Something went wrong, please try again";
    throw new Error(errors[res.status] ?? fallback);
  }
  return res.json() as Promise<T>;
}

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/**
 * The project of the Takeoff section (Part List + Nesting tabs) is the app-wide "Active project" picked in the
 * sidebar. Every tab, including nesting and its imports, works inside a project.
 */
export function TakeoffProjectProvider({ children }: { children: React.ReactNode }) {
  const { projects, setProjects, loadingProjects, activeProjectId: projectId, setActiveProjectId: setProjectId, removeProject } = useActiveProject();

  const [nestingQueue, setNestingQueue] = React.useState<string[]>([]);
  const [nestingQueue1D, setNestingQueue1D] = React.useState<string[]>([]);
  const queueForNesting = React.useCallback((ids: string[], kind: "1D" | "2D" = "2D") => {
    const set = kind === "1D" ? setNestingQueue1D : setNestingQueue;
    set((q) => Array.from(new Set([...q, ...ids])));
  }, []);
  const clearNestingQueue = React.useCallback(() => setNestingQueue([]), []);
  const clearNestingQueue1D = React.useCallback(() => setNestingQueue1D([]), []);

  const workspaceId = projectId;
  const workspaceLabel = projects.find((p) => p.id === projectId)?.name ?? "";

  const createProject = React.useCallback(
    async (name: string) => {
      const proj = await api<ProjectOption>("/api/nesting/auto-project", json("POST", { name, stamp: localStamp() }), {
        403: "You are not allowed to create projects",
      });
      setProjects((prev) => [{ id: proj.id, name: proj.name, number: proj.number }, ...prev]);
      setProjectId(proj.id); // opens empty: its (missing) workspace clears the Nesting tabs
      return proj;
    },
    [setProjectId, setProjects],
  );

  const renameProject = React.useCallback(async (id: string, name: string) => {
    const r = await api<{ name: string }>(`/api/projects/${id}`, json("PATCH", { name }), { 403: "You are not allowed to rename projects" });
    setProjects((prev) => prev.map((p) => (p.id === id ? { ...p, name: r.name } : p)));
  }, [setProjects]);

  const deleteProject = React.useCallback(
    async (id: string) => {
      await api(`/api/projects/${id}`, { method: "DELETE" }, { 403: "You are not allowed to delete projects" });
      removeProject(id); // also clears the sidebar selection if it was this project
    },
    [removeProject],
  );

  return (
    <TakeoffProjectContext.Provider
      value={{
        projects, projectId, setProjectId, loadingProjects, nestingQueue, nestingQueue1D, queueForNesting, clearNestingQueue, clearNestingQueue1D,
        workspaceId, workspaceLabel,
        createProject, renameProject, deleteProject,
      }}
    >
      {children}
    </TakeoffProjectContext.Provider>
  );
}

export function useTakeoffProject() {
  const ctx = React.useContext(TakeoffProjectContext);
  if (!ctx) {
    throw new Error("useTakeoffProject must be used within a TakeoffProjectProvider");
  }
  return ctx;
}
