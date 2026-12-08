import { Hono } from "hono";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import type { AppEnv } from "./lib/auth";
import {
  canAccessAllStaffUnits,
  canReviewIdpRequest,
  listCentralMenteesOrEmpty,
  CentralUnavailableError,
  lookupCentralEmployee,
} from "./lib/central-access";
import { StorageUnavailableError } from "./lib/document-storage";
import { appBasePath, appPath, frontendOrigins } from "./lib/env";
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
import { IdempotencyConflictError } from "./lib/idempotency";

const app = new Hono<AppEnv>();
const allowedOrigins = frontendOrigins();
const apiRoute = appPath("/api/*");

app.use(
  "*",
  secureHeaders({
    crossOriginResourcePolicy: false,
  }),
);

app.use(
  apiRoute,
  cors({
    origin: allowedOrigins,
    allowHeaders: ["Content-Type", "Idempotency-Key"],
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
    maxAge: 600,
  }),
);

app.use(
  apiRoute,
  csrf({
    origin: allowedOrigins,
  }),
);

app.get("/health", (context) => context.json({ status: "ok" }));
if (appBasePath()) {
  app.get(appPath("/health"), (context) => context.json({ status: "ok" }));
}

app.route(appPath("/auth"), authRoutes);

app.use(apiRoute, requireCentralAuth);
app.use(apiRoute, apiRateLimit);
app.use(appPath("/api/idp"), idpMutationRateLimit);
app.use(appPath("/api/idp/*"), idpMutationRateLimit);

app.get(appPath("/api/session"), async (context) => {
  const identity = context.get("auth");
  const [employee, mentees] = identity.source === "employee"
    ? await Promise.all([
        lookupCentralEmployee(identity.personId),
        listCentralMenteesOrEmpty(identity.personId),
      ])
    : [null, []];
  const menteeCount = mentees.length;
  void recordLoginAudit(identity, {
    name: employee?.full_name,
    unit: employee?.unit,
  }).catch((error: unknown) => {
    console.error("[audit] Failed to record login event", error);
  });
  return context.json({
    data: {
      personId: identity.personId,
      organizationId: identity.organizationId,
      full_name: employee?.full_name ?? null,
      email: identity.email,
      source: identity.source,
      unit: employee?.unit ?? null,
      unitId: employee?.unit_id ?? null,
      canViewAllStaffUnits: canAccessAllStaffUnits(identity.role),
      canViewAllStaffActivities: canAccessAllStaffUnits(identity.role),
      canReviewIdpRequests:
        canReviewIdpRequest(identity.role, employee, employee?.unit_id ?? "") ||
        menteeCount > 0,
      isMentor: menteeCount > 0,
      menteeCount,
      avatarUrl: employee?.photo_url ?? null,
      role: identity.role,
      permissions: identity.permissions,
      expiresAt: identity.expiresAt,
    },
  });
});

app.route(appPath("/api/idp"), idpRoutes);
app.route(appPath("/api/dashboard"), dashboardRoutes);
app.route(appPath("/api/admin"), adminRoutes);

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

  if (error instanceof IdempotencyConflictError) {
    return context.json(
      {
        error: {
          code: "idempotency_conflict",
          message: error.message,
        },
      },
      409,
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
