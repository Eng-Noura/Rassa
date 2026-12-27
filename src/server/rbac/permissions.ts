// ============================================================================
// Central RBAC permission matrix.
// Every server action / API route checks against this table instead of
// scattering role checks through the codebase.
// ============================================================================

import type { Role } from "@prisma/client";

export const PERMISSIONS = {
  "projects.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "projects.create": ["ADMIN", "MANAGER", "ENGINEER"],
  "projects.edit": ["ADMIN", "MANAGER", "ENGINEER"],
  "projects.delete": ["ADMIN", "MANAGER", "ENGINEER"],

  "takeoff.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "takeoff.create": ["ADMIN", "MANAGER", "ENGINEER"],
  "takeoff.edit": ["ADMIN", "MANAGER", "ENGINEER"],
  "takeoff.delete": ["ADMIN", "MANAGER", "ENGINEER"],

  "nesting.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "nesting.create": ["ADMIN", "MANAGER", "ENGINEER"],
  "nesting.edit": ["ADMIN", "MANAGER", "ENGINEER"],
  "nesting.delete": ["ADMIN", "MANAGER", "ENGINEER"],

  // Pricing & Estimation
  "pricing.view": ["ADMIN", "MANAGER", "ENGINEER", "VIEWER"],
  "pricing.edit": ["ADMIN", "MANAGER"],
  "pricing.approve": ["ADMIN", "MANAGER"],

  "users.manage": ["ADMIN"],
} as const;

export type PermissionKey = keyof typeof PERMISSIONS;

export function can(role: Role | undefined | null, permission: PermissionKey): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly string[]).includes(role);
}

export function assertCan(role: Role | undefined | null, permission: PermissionKey) {
  if (!can(role, permission)) {
    throw new Error(`Forbidden: role "${role}" lacks permission "${permission}"`);
  }
}
