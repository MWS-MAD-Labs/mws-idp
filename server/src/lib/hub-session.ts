import { createHubSession } from "mws-central-auth/server";
import { envValue, requiredEnv } from "./env";

let session: ReturnType<typeof createHubSession> | null = null;

export function hubSession(): ReturnType<typeof createHubSession> {
  session ??= createHubSession({
    hubBaseUrl: requiredEnv("HUB_BASE_URL"),
    audience: envValue("HUB_ACCESS_AUDIENCE") ?? "mws-apps",
    cookieName: envValue("HUB_ACCESS_COOKIE_NAME") ?? undefined,
  });
  return session;
}
