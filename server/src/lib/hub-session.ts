import { createHubSession } from "mws-central-auth/server";
import { envValue, requiredEnv } from "./env";

let session: ReturnType<typeof createHubSession> | null = null;
const HUB_JWKS_TIMEOUT_MS = 5_000;

const timedFetch = ((input: Parameters<typeof fetch>[0], init: RequestInit = {}) => {
  const timeoutSignal = AbortSignal.timeout(HUB_JWKS_TIMEOUT_MS);
  const signal = init.signal
    ? AbortSignal.any([init.signal, timeoutSignal])
    : timeoutSignal;
  return fetch(input, { ...init, signal });
}) as typeof fetch;

export function hubSession(): ReturnType<typeof createHubSession> {
  session ??= createHubSession({
    hubBaseUrl: requiredEnv("HUB_BASE_URL"),
    audience: envValue("HUB_ACCESS_AUDIENCE") ?? "mws-apps",
    cookieName: envValue("HUB_ACCESS_COOKIE_NAME") ?? undefined,
    fetchImpl: timedFetch,
  });
  return session;
}
