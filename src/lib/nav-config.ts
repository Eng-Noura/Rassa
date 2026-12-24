import { FolderKanban, UserCog, Ruler } from "lucide-react";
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
  { label: "Nesting", href: "/takeoff", icon: Ruler },
  { label: "Users", href: "/users", icon: UserCog, roles: ["ADMIN"] },
];

export function visibleNavItems(role: Role | undefined) {
  return NAV_ITEMS.filter((item) => !item.roles || (role && item.roles.includes(role)));
}
