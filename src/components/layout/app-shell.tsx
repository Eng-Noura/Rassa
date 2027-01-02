"use client";
import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Sidebar } from "./sidebar";
import { MobileNav } from "./mobile-nav";
import { Topbar } from "./topbar";
import { ActiveProjectProvider } from "./active-project";
import { NAV_ITEMS, activeNavHref } from "@/lib/nav-config";
import type { Role } from "@prisma/client";
import { BillingNotice } from "@/features/billing/billing-notice";

const SUBTITLES: Record<string, string> = {
  "/projects": "Your nesting projects",
  "/billing": "Your plan and payments",
  "/users": "Manage platform users and access",
};

export function AppShell({
  user,
  children,
}: {
  user: { name: string; email: string; role: Role };
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  // desktop sidebar open/closed; remembered between visits (read after mount so server and client HTML match)
  const [sidebarOpen, setSidebarOpen] = React.useState(true);
  React.useEffect(() => {
    try {
      if (localStorage.getItem("sidebar-open") === "0") setSidebarOpen(false);
    } catch {}
  }, []);
  const toggleSidebar = React.useCallback(() => {
    setSidebarOpen((v) => {
      try {
        localStorage.setItem("sidebar-open", v ? "0" : "1");
      } catch {}
      return !v;
    });
  }, []);
  // Ctrl/Cmd+B toggles it, except while typing in a field
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "b") return;
      if ((e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable=true]")) return;
      e.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleSidebar]);
  const pathname = usePathname();
  const current = activeNavHref(pathname, useSearchParams().get("view"));
  const activeItem = NAV_ITEMS.find((i) => i.href === current);
  const title = pathname.startsWith("/takeoff/pricing") ? "Pricing" : activeItem?.label ?? "Rassa";
  const subtitle = activeItem ? SUBTITLES[activeItem.href] : undefined;

  return (
    <ActiveProjectProvider>
    <div className="flex h-screen overflow-hidden bg-background">
      <Sidebar role={user.role} open={sidebarOpen} />
      <MobileNav role={user.role} open={mobileOpen} onOpenChange={setMobileOpen} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Topbar title={title} subtitle={subtitle} user={user} onToggleSidebar={() => setMobileOpen(true)} sidebarOpen={sidebarOpen} onToggleDesktopSidebar={toggleSidebar} />
        <main className="flex-1 space-y-6 overflow-y-auto p-4 md:p-6"><BillingNotice path={pathname} />{children}</main>
      </div>
    </div>
    </ActiveProjectProvider>
  );
}