import type { PermissionManifestEntry } from "mws-central-auth/data-client";

export const APP_PERMISSIONS = [
  "dashboard.read",
  "idp.read",
  "idp.create",
  "idp.update",
  "idp.delete",
  "staff.read",
  "staff.all.read",
  "audit.read",
] as const;

export type AppPermission = (typeof APP_PERMISSIONS)[number];
export type AppRole = "USER" | "ADMIN" | "DIRECTOR" | "SUPER_ADMIN";

export const PERMISSION_MANIFEST = [
  {
    key: "dashboard.read",
    description: "Open the personal IDP dashboard",
  },
  {
    key: "idp.read",
    description: "View personal IDP entries",
    requires: ["dashboard.read"],
  },
  {
    key: "idp.create",
    description: "Create personal IDP entries",
    requires: ["idp.read"],
  },
  {
    key: "idp.update",
    description: "Update personal IDP entries",
    requires: ["idp.read"],
  },
  {
    key: "idp.delete",
    description: "Delete personal IDP entries",
    requires: ["idp.read"],
  },
  {
    key: "staff.read",
    description: "View the Central-managed staff directory and staff IDP activity",
    requires: ["dashboard.read"],
  },
  {
    key: "staff.all.read",
    description: "View staff data and analytics across all units",
    requires: ["staff.read"],
  },
  {
    key: "audit.read",
    description: "View the IDP system audit log",
    requires: ["staff.read"],
  },
] as const satisfies readonly PermissionManifestEntry[];

const USER_PERMISSIONS = [
  "dashboard.read",
  "idp.read",
  "idp.create",
  "idp.update",
  "idp.delete",
] as const satisfies readonly AppPermission[];

export const ROLE_PERMISSIONS: Record<AppRole, readonly AppPermission[]> = {
  USER: USER_PERMISSIONS,
  ADMIN: [...USER_PERMISSIONS, "staff.read"],
  DIRECTOR: [...USER_PERMISSIONS, "staff.read", "staff.all.read"],
  SUPER_ADMIN: APP_PERMISSIONS,
};

export const ROLE_ROUTES: Record<AppRole, readonly string[]> = {
  USER: [
    "/",
    "/history",
    "/history/input",
    "/history/input/:id",
    "/history/input/:id/edit",
    "/requests",
  ],
  ADMIN: [
    "/",
    "/history",
    "/history/input",
    "/history/input/:id",
    "/history/input/:id/edit",
    "/staff",
    "/requests",
    "/staff/activities",
    "/staff/activities/:id",
    "/analytics",
    "/data-transfer",
  ],
  DIRECTOR: [
    "/",
    "/history",
    "/history/input",
    "/history/input/:id",
    "/history/input/:id/edit",
    "/staff",
    "/requests",
    "/staff/activities",
    "/staff/activities/:id",
    "/analytics",
    "/data-transfer",
  ],
  SUPER_ADMIN: [
    "/",
    "/history",
    "/history/input",
    "/history/input/:id",
    "/history/input/:id/edit",
    "/staff",
    "/requests",
    "/staff/activities",
    "/staff/activities/:id",
    "/analytics",
    "/data-transfer",
    "/logs",
  ],
};

const permissionSet = new Set<string>(APP_PERMISSIONS);

export function isAppPermission(value: string): value is AppPermission {
  return permissionSet.has(value);
}

export function normalizePermissions(values: readonly string[]): AppPermission[] {
  return Array.from(new Set(values.filter(isAppPermission)));
}

export function normalizeAppRole(value: string): AppRole | null {
  const normalized = value.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return normalized === "USER" ||
    normalized === "ADMIN" ||
    normalized === "DIRECTOR" ||
    normalized === "SUPER_ADMIN"
    ? normalized
    : null;
}

export function hasPermission(
  permissions: readonly string[],
  permission: AppPermission,
): boolean {
  return permissions.includes(permission);
}

export function hasRolePermissionSet(
  role: AppRole,
  permissions: readonly string[],
): boolean {
  return ROLE_PERMISSIONS[role].every((permission) =>
    permissions.includes(permission),
  );
}

export function hasExactRolePermissionSet(
  role: AppRole,
  permissions: readonly string[],
): boolean {
  const normalized = normalizePermissions(permissions);
  return (
    normalized.length === ROLE_PERMISSIONS[role].length &&
    hasRolePermissionSet(role, normalized)
  );
}
