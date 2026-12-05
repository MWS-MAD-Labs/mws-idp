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

export function hasPermission(
  permissions: readonly string[],
  permission: AppPermission,
) {
  return permissions.includes(permission);
}
