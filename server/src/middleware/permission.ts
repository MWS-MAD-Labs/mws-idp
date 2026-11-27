import { createMiddleware } from "hono/factory";
import type { AppPermission } from "../lib/access-control";
import { hasPermission } from "../lib/access-control";
import type { AppEnv } from "../lib/auth";

export function requirePermission(permission: AppPermission) {
  return createMiddleware<AppEnv>(async (context, next) => {
    const identity = context.get("auth");
    if (!hasPermission(identity.permissions, permission)) {
      return context.json(
        {
          error: {
            code: "forbidden",
            message: "You do not have permission to perform this action",
          },
        },
        403,
      );
    }

    await next();
  });
}
