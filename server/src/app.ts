import { Hono } from "hono";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { AppEnv } from "./lib/auth";
import {
  CentralUnavailableError,
  lookupCentralEmployee,
  lookupCentralMeAvatar,
} from "./lib/central-access";
import { frontendOrigins } from "./lib/env";
import { StorageUnavailableError } from "./lib/minio";
import { requireCentralAuth } from "./middleware/auth";
import {
  apiRateLimit,
  idpMutationRateLimit,
} from "./middleware/rate-limit";
import adminRoutes from "./routes/admin";
import authRoutes from "./routes/auth";
import dashboardRoutes from "./routes/dashboard";
import idpRoutes from "./routes/idp";
import { recordLoginAudit } from "./services/idp-service";

const app = new Hono<AppEnv>();
const allowedOrigins = frontendOrigins();

app.use(
  "*",
  secureHeaders({
    crossOriginResourcePolicy: false,
  }),
);

app.use(
  "/api/*",
  cors({
    origin: allowedOrigins,
    allowHeaders: ["Content-Type"],
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
    maxAge: 600,
  }),
);

app.use(
  "/api/*",
  csrf({
    origin: allowedOrigins,
  }),
);

app.get("/health", (context) => context.json({ status: "ok" }));

app.route("/auth", authRoutes);

app.use("/api/*", requireCentralAuth);
app.use("/api/*", apiRateLimit);
app.use("/api/idp", idpMutationRateLimit);
app.use("/api/idp/*", idpMutationRateLimit);

app.get("/api/session", async (context) => {
  const identity = context.get("auth");
  const [employee, avatarUrl] = await Promise.all([
    identity.source === "employee"
      ? lookupCentralEmployee(identity.personId)
      : Promise.resolve(null),
    lookupCentralMeAvatar(context.req.header("cookie") ?? null),
    recordLoginAudit(identity).catch((error: unknown) => {
      console.error("[audit] Failed to record login event", error);
    }),
  ]);
  return context.json({
    data: {
      personId: identity.personId,
      organizationId: identity.organizationId,
      email: identity.email,
      source: identity.source,
      unit: employee?.unit ?? null,
      unitId: employee?.unit_id ?? null,
      avatarUrl,
      role: identity.role,
      permissions: identity.permissions,
      expiresAt: identity.expiresAt,
    },
  });
});

app.route("/api/idp", idpRoutes);
app.route("/api/dashboard", dashboardRoutes);
app.route("/api/admin", adminRoutes);

app.notFound((context) =>
  context.json(
    { error: { code: "not_found", message: "Route not found" } },
    404,
  ),
);

app.onError((error, context) => {
  if (error instanceof HTTPException) return error.getResponse();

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

  if (error instanceof StorageUnavailableError) {
    return context.json(
      {
        error: {
          code: "storage_unavailable",
          message: "Document storage is temporarily unavailable",
        },
      },
      503,
    );
  }

  console.error("[server] Unhandled request error", error);
  return context.json(
    {
      error: {
        code: "internal_error",
        message: "An unexpected error occurred",
      },
    },
    500,
  );
});

export default app;
