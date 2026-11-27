import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../lib/auth";

type RateLimitOptions = {
  limit: number;
  windowMs: number;
  namespace: string;
  unsafeMethodsOnly?: boolean;
};

type Counter = { count: number; resetAt: number };
const counters = new Map<string, Counter>();
let requestsSinceCleanup = 0;

export function clearRateLimitCounters(): void {
  counters.clear();
}

function cleanupExpired(now: number): void {
  requestsSinceCleanup += 1;
  if (requestsSinceCleanup < 250) return;
  requestsSinceCleanup = 0;
  for (const [key, counter] of counters) {
    if (counter.resetAt <= now) counters.delete(key);
  }
}

export function rateLimit(options: RateLimitOptions) {
  return createMiddleware<AppEnv>(async (context, next) => {
    if (
      options.unsafeMethodsOnly &&
      ["GET", "HEAD", "OPTIONS"].includes(context.req.method)
    ) {
      await next();
      return;
    }

    const identity = context.get("auth");
    const now = Date.now();
    cleanupExpired(now);
    const key = `${options.namespace}:${identity.organizationId}:${identity.personId}`;
    const current = counters.get(key);
    const counter =
      !current || current.resetAt <= now
        ? { count: 0, resetAt: now + options.windowMs }
        : current;
    counter.count += 1;
    counters.set(key, counter);

    const remaining = Math.max(0, options.limit - counter.count);
    const resetSeconds = Math.max(1, Math.ceil((counter.resetAt - now) / 1_000));
    context.header("RateLimit-Limit", String(options.limit));
    context.header("RateLimit-Remaining", String(remaining));
    context.header("RateLimit-Reset", String(resetSeconds));

    if (counter.count > options.limit) {
      context.header("Retry-After", String(resetSeconds));
      return context.json(
        {
          error: {
            code: "rate_limit_exceeded",
            message: "Too many requests. Please try again later",
          },
        },
        429,
      );
    }

    await next();
  });
}

export const apiRateLimit = rateLimit({
  namespace: "api",
  limit: 120,
  windowMs: 60_000,
});

export const idpMutationRateLimit = rateLimit({
  namespace: "idp-mutation",
  limit: 30,
  windowMs: 60_000,
  unsafeMethodsOnly: true,
});

export const documentUploadRateLimit = rateLimit({
  namespace: "document-upload",
  limit: 10,
  windowMs: 15 * 60_000,
});
