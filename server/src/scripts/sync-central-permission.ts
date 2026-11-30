import {
  CentralDataClient,
  comparePermissions,
  permissionCheckFailed,
} from "mws-central-auth/data-client";
import {
  PERMISSION_MANIFEST,
  ROLE_PERMISSIONS,
} from "../lib/access-control";
import {
  centralApiBase,
  centralApiToken,
  centralApplicationId,
  centralRequestTimeoutMs,
} from "../lib/central-config";

const [mode, ...flags] = process.argv.slice(2);

type PermissionCheckResult = {
  notRegistered: string[];
  wouldDrop: string[];
  unknownToCode: string[];
  requiresDiffer: string[];
};

function client() {
  return new CentralDataClient({
    baseUrl: centralApiBase(),
    token: centralApiToken(),
    timeoutMs: centralRequestTimeoutMs(),
  });
}

function printRolePresets() {
  for (const [role, permissions] of Object.entries(ROLE_PERMISSIONS)) {
    console.info(`[permissions] ${role}: ${permissions.join(", ")}`);
  }
}

async function sync() {
  const result = await client().publishPermissions(
    centralApplicationId(),
    [...PERMISSION_MANIFEST],
    { confirmRemovals: flags.includes("--confirm-removals") },
  );
  console.info(
    `[permissions] Published ${result.total} permissions (${result.added} new) for ${result.application_id}`,
  );
  if (result.deprecated.length > 0) {
    console.warn(`[permissions] Deprecated: ${result.deprecated.join(", ")}`);
  }
  for (const role of result.affected_roles) {
    console.warn(
      `[permissions] ${role.role} still carries deprecated permissions: ${role.permissions.join(", ")}`,
    );
  }
  printRolePresets();
  console.info(
    "[permissions] Apply these role presets in Central; this script only publishes the application manifest.",
  );
}

async function check() {
  const central = client();
  const applicationId = centralApplicationId();
  const [registered, usage] = await Promise.all([
    central.listRegisteredPermissions(applicationId),
    central.permissionUsage(applicationId),
  ]);
  const result = comparePermissions(
    [...PERMISSION_MANIFEST],
    registered,
    usage,
  ) as PermissionCheckResult;
  for (const [label, values] of Object.entries(result)) {
    if (values.length > 0) {
      console.warn(`[permissions] ${label}: ${values.join(", ")}`);
    }
  }
  if (
    permissionCheckFailed(result, {
      allowRemovals: flags.includes("--allow-removals"),
    })
  ) {
    throw new Error("IDP permissions do not match Central");
  }
  console.info("[permissions] IDP permissions match Central");
  printRolePresets();
}

async function main() {
  if (mode === "sync") return sync();
  if (mode === "check") return check();
  throw new Error("Use `sync` or `check`");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
