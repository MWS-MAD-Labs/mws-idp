import {
  envValue,
  positiveIntegerEnv,
  requiredEnv,
} from "./env";

export function centralApiBase(): string {
  return requiredEnv("CENTRAL_API_BASE_URL")
    .replace(/\/+$/, "")
    .replace(/\/api\/internal$/, "");
}

export function centralApiToken(): string {
  return requiredEnv("CENTRAL_API_TOKEN");
}

export function centralOrganizationId(): string {
  return requiredEnv("CENTRAL_ORGANIZATION_ID");
}

export function centralApplicationId(): string {
  return (
    envValue("CENTRAL_APPLICATION_ID") ??
    envValue("HUB_SSO_APP_ID") ??
    "idp"
  );
}

export function centralRequestTimeoutMs(): number {
  return positiveIntegerEnv("CENTRAL_REQUEST_TIMEOUT_MS", 5_000);
}

export function centralAccessCacheMs(): number {
  return positiveIntegerEnv("CENTRAL_ACCESS_CACHE_SECONDS", 30) * 1_000;
}
