import { config } from "dotenv";
import { fileURLToPath } from "node:url";

config({
  path: fileURLToPath(new URL("../.env", import.meta.url)),
  quiet: true,
});

export function envValue(name: string): string | null {
  return process.env[name]?.trim() || null;
}

export function requiredEnv(name: string): string {
  const value = envValue(name);
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

export function positiveIntegerEnv(name: string, fallback: number): number {
  const value = Number(envValue(name));
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function isProduction(): boolean {
  return envValue("NODE_ENV")?.toLowerCase() === "production";
}

export function serverPort(): number {
  return positiveIntegerEnv("PORT", 3000);
}

export function frontendOrigins(): string[] {
  const configured = envValue("FRONTEND_URL");
  if (configured) {
    return configured
      .split(",")
      .map((origin) => origin.trim().replace(/\/+$/, ""))
      .filter(Boolean);
  }

  if (isProduction()) throw new Error("FRONTEND_URL is not configured");
  return ["http://localhost:5173", "http://127.0.0.1:5173"];
}
