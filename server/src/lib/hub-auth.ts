import { lookupCentralEntitlement } from "./central-access";
import { toAuthIdentity, type HubAuthResult } from "./auth";
import { hubSession } from "./hub-session";

export async function authenticateHubRequest(
  cookieHeader: string | null,
): Promise<HubAuthResult> {
  const claims = await hubSession().fromCookieHeader(cookieHeader);
  if (!claims) return { status: "unauthenticated" };

  const entitlement = await lookupCentralEntitlement(claims.sub);
  if (!entitlement) return { status: "forbidden" };

  return {
    status: "authenticated",
    identity: toAuthIdentity(claims, entitlement),
  };
}
