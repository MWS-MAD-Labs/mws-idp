import { createMiddleware } from "hono/factory";
import { CentralUnavailableError } from "../lib/central-access";
import type { AppEnv } from "../lib/auth";
import { authenticateHubRequest } from "../lib/hub-auth";

export const requireCentralAuth = createMiddleware<AppEnv>(
  async (context, next) => {
    let result;
    try {
      result = await authenticateHubRequest(
        context.req.header("cookie") ?? null,
      );
    } catch (error) {
      if (error instanceof CentralUnavailableError) {
        return context.json(
          {
            error: {
              code: "central_unavailable",
              message: "Identity service is temporarily unavailable",
            },
          },
          503,
        );
      }
      throw error;
    }

    if (result.status === "unauthenticated") {
      return context.json(
        {
          error: {
            code: "unauthorized",
            message: "Authentication is required",
          },
        },
        401,
      );
    }

    if (result.status === "forbidden") {
      return context.json(
        {
          error: {
            code: "forbidden",
            message: "This account does not have access to the application",
          },
        },
        403,
      );
    }

    context.set("auth", result.identity);
    await next();
  },
);
