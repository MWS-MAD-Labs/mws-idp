import type { ApplicationEntitlement } from "mws-central-auth/data-client";
import type { HubSessionClaims } from "mws-central-auth/server";
import {
  normalizeAppRole,
  normalizePermissions,
  type AppPermission,
  type AppRole,
} from "./access-control";

export type AuthIdentity = {
  personId: string;
  organizationId: string;
  applicationId: string;
  email: string;
  source: HubSessionClaims["source"];
  sessionId: string;
  role: AppRole;
  permissions: readonly AppPermission[];
  entitlementId: string;
  entitlementVersion: number;
  expiresAt: number;
};

export type HubAuthResult =
  | { status: "authenticated"; identity: AuthIdentity }
  | { status: "unauthenticated" }
  | { status: "forbidden" };

export type AppEnv = {
  Variables: {
    auth: AuthIdentity;
  };
};

export function toAuthIdentity(
  claims: HubSessionClaims,
  entitlement: ApplicationEntitlement,
): AuthIdentity {
  const role = normalizeAppRole(entitlement.role);
  if (!role) throw new Error("Unsupported Central role");

  return {
    personId: claims.sub,
    organizationId: entitlement.organization_id,
    applicationId: entitlement.application_id,
    email: claims.email,
    source: claims.source,
    sessionId: claims.sid,
    role,
    permissions: normalizePermissions(entitlement.permissions),
    entitlementId: entitlement.id,
    entitlementVersion: entitlement.version,
    expiresAt: claims.exp,
  };
}
