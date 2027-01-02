"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { activeNavHref, type NavItem } from "@/lib/nav-config";

/** Payments waiting for the billing manager. Anyone else gets 403 from the route, so sees nothing. */
function usePaymentsWaiting(pathname: string) {
  const [count, setCount] = React.useState(0);
  React.useEffect(() => {
    let gone = false;
    const read = () => fetch("/api/billing/admin/payments", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((list: unknown[]) => { if (!gone) setCount(list.length); })
      .catch(() => {});
    void read();
    const timer = setInterval(read, 60_000);
    window.addEventListener("billing-changed", read);
    return () => { gone = true; clearInterval(timer); window.removeEventListener("billing-changed", read); };
  }, [pathname]);
  return count;
}

export function NavList({ items, collapsed, onNavigate }: { items: NavItem[]; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const current = activeNavHref(pathname, useSearchParams().get("view"));
  const waiting = usePaymentsWaiting(pathname);
  return (
    <>
      {items.map((item) => (
        <Link key={item.href} href={item.href} onClick={onNavigate} title={collapsed ? item.label : undefined}
          className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
            collapsed && "justify-center",
            item.href === current ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white")}>
          <item.icon className="h-4 w-4 shrink-0" />
          {!collapsed && item.label}
          {item.href === "/billing" && waiting > 0 && (
            <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1.5 text-[11px] font-bold text-white" aria-label={`${waiting} payments waiting`}>
              {waiting}
            </span>
          )}
        </Link>
      ))}
    </>
  );
}
