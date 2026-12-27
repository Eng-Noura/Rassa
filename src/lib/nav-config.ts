import { FolderKanban, UserCog, Ruler, Layers, ListTree, CreditCard } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Role } from "@prisma/client";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  roles?: Role[]; // omit = visible to all authenticated roles
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Projects", href: "/projects", icon: FolderKanban },
  { label: "Part List", href: "/takeoff", icon: ListTree },
  { label: "2D Nesting", href: "/takeoff/nesting", icon: Layers },
  { label: "1D Nesting", href: "/takeoff/nesting?view=1d", icon: Ruler },
  { label: "Subscription", href: "/billing", icon: CreditCard },
  { label: "Users", href: "/users", icon: UserCog, roles: ["ADMIN"] },
];

/** The menu entry of the page being shown. 2D and 1D share a path and differ by `?view=1d`. */
export function activeNavHref(pathname: string, view: string | null): string | undefined {
  if (pathname.startsWith("/takeoff/nesting")) return view === "1d" ? "/takeoff/nesting?view=1d" : "/takeoff/nesting";
  return NAV_ITEMS.find((i) => pathname.startsWith(i.href))?.href;
}

export function visibleNavItems(role: Role | undefined) {
  return NAV_ITEMS.filter((item) => !item.roles || (role && item.roles.includes(role)));
}
