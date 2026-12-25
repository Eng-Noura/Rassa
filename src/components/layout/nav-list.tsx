"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { activeNavHref, type NavItem } from "@/lib/nav-config";

export function NavList({ items, collapsed, onNavigate }: { items: NavItem[]; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const current = activeNavHref(pathname, useSearchParams().get("view"));
  return (
    <>
      {items.map((item) => (
        <Link key={item.href} href={item.href} onClick={onNavigate} title={collapsed ? item.label : undefined}
          className={cn("flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition",
            collapsed && "justify-center",
            item.href === current ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white")}>
          <item.icon className="h-4 w-4 shrink-0" />
          {!collapsed && item.label}
        </Link>
      ))}
    </>
  );
}
