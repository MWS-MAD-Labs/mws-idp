import { beforeEach, describe, expect, it } from "bun:test";
import { Hono } from "hono";
import {
  APP_PERMISSIONS,
  PERMISSION_MANIFEST,
  ROLE_PERMISSIONS,
  ROLE_ROUTES,
  hasExactRolePermissionSet,
  hasRolePermissionSet,
  normalizeAppRole,
  normalizePermissions,
} from "../lib/access-control";
import {
  idpInputSchema,
} from "../lib/idp-contract";
import type { AppEnv, AuthIdentity } from "../lib/auth";
import { requirePermission } from "../middleware/permission";
import {
  clearRateLimitCounters,
  rateLimit,
} from "../middleware/rate-limit";
import {
  DocumentValidationError,
  googleDriveDocumentLocation,
  validateDocumentFiles,
} from "../services/document-service";
import {
  canAccessAllAnalyticsUnits,
  canAccessAllStaffUnits,
  canAccessStaffActivity,
  canReviewIdpRequest,
  staffDirectoryUnitId,
} from "../lib/central-access";
import { isGoogleDriveStorageKey } from "../lib/document-storage";
import { parseIdempotencyKey } from "../lib/idempotency";

const identity: AuthIdentity = {
  personId: "person-1",
  organizationId: "organization-1",
  applicationId: "idp",
  email: "member@example.com",
  source: "employee",
  sessionId: "session-1",
  role: "USER",
  permissions: [...ROLE_PERMISSIONS.USER],
  entitlementId: "entitlement-1",
  entitlementVersion: 1,
  expiresAt: 4_102_444_800,
};

describe("Central permission contract", () => {
  it("publishes every permission once with valid dependencies", () => {
    const keys = PERMISSION_MANIFEST.map((permission) => permission.key);
    expect(keys).toEqual([...APP_PERMISSIONS]);
    expect(new Set(keys).size).toBe(keys.length);
    for (const permission of PERMISSION_MANIFEST) {
      const requirements =
        "requires" in permission ? permission.requires : [];
      for (const required of requirements) {
        expect(keys).toContain(required);
      }
    }
  });

  it("keeps role access cumulative", () => {
    expect(
      ROLE_PERMISSIONS.USER.every((permission) =>
        ROLE_PERMISSIONS.ADMIN.includes(permission),
      ),
    ).toBe(true);
    expect(
      ROLE_PERMISSIONS.ADMIN.every((permission) =>
        ROLE_PERMISSIONS.DIRECTOR.includes(permission),
      ),
    ).toBe(true);
    expect(
      ROLE_PERMISSIONS.DIRECTOR.every((permission) =>
        ROLE_PERMISSIONS.SUPER_ADMIN.includes(permission),
      ),
    ).toBe(true);
    expect(ROLE_ROUTES.USER).not.toContain("/staff");
    expect(ROLE_ROUTES.USER).not.toContain("/data-transfer");
    expect(ROLE_ROUTES.USER).not.toContain("/analytics");
    expect(ROLE_ROUTES.ADMIN).toContain("/analytics");
    expect(ROLE_ROUTES.ADMIN).toContain("/data-transfer");
    expect(ROLE_ROUTES.ADMIN).not.toContain("/logs");
    expect(ROLE_ROUTES.DIRECTOR).toContain("/analytics");
    expect(ROLE_ROUTES.DIRECTOR).toContain("/data-transfer");
    expect(ROLE_ROUTES.DIRECTOR).not.toContain("/logs");
    expect(ROLE_PERMISSIONS.DIRECTOR).toContain("staff.all.read");
    expect(ROLE_PERMISSIONS.DIRECTOR).not.toContain("audit.read");
    expect(ROLE_PERMISSIONS.ADMIN).not.toContain("staff.all.read");
    expect(ROLE_ROUTES.SUPER_ADMIN).toContain("/data-transfer");
    expect(ROLE_ROUTES.SUPER_ADMIN).toContain("/analytics");
    expect(ROLE_ROUTES.SUPER_ADMIN).toContain("/logs");
  });

  it("normalizes Central role spelling and ignores unknown permissions", () => {
    expect(normalizeAppRole("super admin")).toBe("SUPER_ADMIN");
    expect(normalizeAppRole("super-admin")).toBe("SUPER_ADMIN");
    expect(normalizeAppRole("director")).toBe("DIRECTOR");
    expect(normalizeAppRole("owner")).toBeNull();
    expect(normalizePermissions(["idp.read", "unknown", "idp.read"])).toEqual([
      "idp.read",
    ]);
    expect(
      hasRolePermissionSet("USER", [...ROLE_PERMISSIONS.USER]),
    ).toBe(true);
    expect(hasRolePermissionSet("USER", ["dashboard.read"])).toBe(false);
    expect(
      hasExactRolePermissionSet("ADMIN", [
        ...ROLE_PERMISSIONS.ADMIN,
        "audit.read",
      ]),
    ).toBe(false);
  });
});

describe("Central employee directory", () => {
  it("resolves own-unit and all-unit directory filters", () => {
    expect(staffDirectoryUnitId({ unit_id: "unit-secondary" }, false)).toBe(
      "unit-secondary",
    );
    expect(staffDirectoryUnitId({ unit_id: "unit-secondary" }, true)).toBeUndefined();
    expect(staffDirectoryUnitId(null, false)).toBeNull();
  });

  it("keeps directory scope role-based", () => {
    expect(canAccessAllStaffUnits("ADMIN")).toBe(false);
    expect(canAccessAllStaffUnits("DIRECTOR")).toBe(true);
    expect(canAccessAllStaffUnits("SUPER_ADMIN")).toBe(true);
  });

  it("allows Director, DGM, and Head of Care to filter analytics across units", () => {
    const employee = (job_position: string, job_level = "") => ({
      job_position,
      job_level,
    });
    expect(canAccessAllAnalyticsUnits("DIRECTOR", null)).toBe(true);
    expect(
      canAccessAllAnalyticsUnits("ADMIN", employee("DGM Operations")),
    ).toBe(true);
    expect(
      canAccessAllAnalyticsUnits("ADMIN", employee("Head of Care")),
    ).toBe(true);
    expect(
      canAccessAllAnalyticsUnits("ADMIN", employee("Head of Secondary")),
    ).toBe(false);
  });

  it("limits admins to their unit and lets directors cross units", () => {
    const head = {
      unit: "Secondary School",
      unit_id: "unit-secondary",
      job_position: "Head of Secondary",
      job_level: "Head",
    };
    expect(canAccessStaffActivity(head, "unit-secondary")).toBe(true);
    expect(canAccessStaffActivity(head, "unit-primary")).toBe(false);
    expect(canAccessStaffActivity(head, "unit-primary", "DIRECTOR")).toBe(true);
    expect(canAccessStaffActivity(null, "unit-primary")).toBe(false);
    expect(canReviewIdpRequest("ADMIN", head, "unit-secondary")).toBe(true);
    expect(canReviewIdpRequest("ADMIN", head, "unit-primary")).toBe(false);
    // A Head by job title alone, or a Director, no longer approves by role.
    expect(canReviewIdpRequest("USER", head, "unit-secondary")).toBe(false);
    expect(canReviewIdpRequest("DIRECTOR", head, "unit-secondary")).toBe(false);
    expect(canReviewIdpRequest("DIRECTOR", head, "unit-primary")).toBe(false);
    expect(canReviewIdpRequest("SUPER_ADMIN", null, "unit-primary")).toBe(true);
  });
});

describe("document storage routing", () => {
  it("distinguishes new Google Drive IDs from legacy MinIO object keys", () => {
    expect(isGoogleDriveStorageKey("gdrive:drive-file-id")).toBe(true);
    expect(
      isGoogleDriveStorageKey("organization/person/entry/object"),
    ).toBe(false);
  });

  it("builds unit folders and readable file names", () => {
    expect(
      googleDriveDocumentLocation({
        unit: "Secondary School",
        name: "Budi Santoso",
        category: "PHYSICAL_HEALTH",
        mimeType: "image/png",
      }),
    ).toEqual({
      folderName: "secondary-school",
      fileName: "secondary-school_budi-santoso_physical-health.png",
    });
  });
});

describe("permission middleware", () => {
  it("allows an assigned permission and rejects an unassigned permission", async () => {
    const app = new Hono<AppEnv>();
    app.use("*", async (context, next) => {
      context.set("auth", identity);
      await next();
    });
    app.get("/own", requirePermission("idp.read"), (context) =>
      context.json({ ok: true }),
    );
    app.get("/audit", requirePermission("audit.read"), (context) =>
      context.json({ ok: true }),
    );

    expect((await app.request("/own")).status).toBe(200);
    const forbidden = await app.request("/audit");
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toEqual({
      error: {
        code: "forbidden",
        message: "You do not have permission to perform this action",
      },
    });
  });
});

describe("IDP business validation", () => {
  it("accepts UUID idempotency keys and rejects missing or arbitrary values", () => {
    expect(parseIdempotencyKey("550e8400-e29b-41d4-a716-446655440000")).toBe(
      "550e8400-e29b-41d4-a716-446655440000",
    );
    expect(parseIdempotencyKey("repeat-me")).toBeNull();
    expect(parseIdempotencyKey(undefined)).toBeNull();
  });

  it("maps frontend categories to Prisma enum values", () => {
    expect(
      idpInputSchema.parse({
        category: "physical-health",
        activity: "Morning run",
        durationMinutes: 30,
      }),
    ).toEqual({
      category: "PHYSICAL_HEALTH",
      activity: "Morning run",
      durationMinutes: 30,
    });
  });

  it("rejects invalid duration and blank activity", () => {
    expect(
      idpInputSchema.safeParse({
        category: "career",
        activity: " ",
        durationMinutes: 0,
      }).success,
    ).toBe(false);
    expect(
      idpInputSchema.safeParse({
        category: "career",
        activity: "A valid activity",
        durationMinutes: 525_601,
      }).success,
    ).toBe(false);
    expect(
      idpInputSchema.safeParse({
        category: "career",
        activity: "A valid activity",
        durationMinutes: 525_600,
      }).success,
    ).toBe(true);
  });

  it("accepts valid document signatures and rejects spoofed content", async () => {
    const validPdf = new File(["%PDF-1.7\ncontent"], "evidence.pdf", {
      type: "application/pdf",
    });
    await expect(validateDocumentFiles([validPdf])).resolves.toBeUndefined();

    const spoofedPdf = new File(["not a pdf"], "spoofed.pdf", {
      type: "application/pdf",
    });
    await expect(validateDocumentFiles([spoofedPdf])).rejects.toBeInstanceOf(
      DocumentValidationError,
    );
  });
});

describe("rate-limit middleware", () => {
  beforeEach(() => clearRateLimitCounters());

  it("returns retry headers after the per-user limit is exceeded", async () => {
    const app = new Hono<AppEnv>();
    app.use("*", async (context, next) => {
      context.set("auth", identity);
      await next();
    });
    app.use(
      "*",
      rateLimit({ namespace: "test", limit: 2, windowMs: 60_000 }),
    );
    app.get("/limited", (context) => context.json({ ok: true }));

    expect((await app.request("/limited")).status).toBe(200);
    const second = await app.request("/limited");
    expect(second.status).toBe(200);
    expect(second.headers.get("RateLimit-Remaining")).toBe("0");

    const blocked = await app.request("/limited");
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).not.toBeNull();
    expect(await blocked.json()).toEqual({
      error: {
        code: "rate_limit_exceeded",
        message: "Too many requests. Please try again later",
      },
    });
  });
});
