import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { AppEnv } from "../lib/auth";
import {
  canAccessAllStaffUnits,
  canAccessStaffActivity,
  isCentralMentorOf,
  listCentralEmployees,
  listCentralMentees,
  listCentralMenteesOrEmpty,
  lookupCentralEmployee,
  staffDirectoryUnitId,
} from "../lib/central-access";
import {
  changeRequestListSchema,
  changeRequestParamSchema,
  changeRequestReviewSchema,
  documentParamSchema,
  idpListQuerySchema,
  paginationSchema,
  personParamSchema,
} from "../lib/idp-contract";
import { zValidator } from "../lib/validation";
import { requirePermission } from "../middleware/permission";
import { hasPermission } from "../lib/access-control";
import { createMiddleware } from "hono/factory";
import {
  getActivitySummaryByPersonIds,
  listAuditLogs,
  listEntriesForPerson,
  recordStaffActivitiesViewAudit,
} from "../services/idp-service";
import {
  listReviewRequests,
  RequestNoLongerPendingError,
  ReviewForbiddenError,
  reviewChangeRequest,
} from "../services/idp-change-request-service";
import { parseIdempotencyKey } from "../lib/idempotency";
import { IdpAuditAction } from "../generated/prisma/enums";
import {
  DataTransferValidationError,
  exportIdpData,
  importDataBatch,
  previewDataImport,
} from "../services/data-transfer-service";
import {
  AdminAnalyticsScopeError,
  getAdminAnalytics,
  getMentorAnalytics,
  getStaffAnalytics,
} from "../services/admin-analytics-service";
import {
  AnalyticsExportTooLargeError,
  exportAnalytics,
} from "../services/analytics-export-service";
import { DASHBOARD_PERIODS, periodDateRange } from "../lib/dashboard";
import { downloadDocumentForPerson } from "../services/document-service";
import { checkinInputSchema, listMentoringCheckins, saveMentoringCheckin } from "../services/mentoring-checkin-service";

const adminRoutes = new Hono<AppEnv>();

// Mentors assigned by CARE in Central get Admin-like access to their mentees,
// even when their own role has no staff.read.
const requireStaffReadOrMentor = createMiddleware<AppEnv>(async (context, next) => {
  const identity = context.get("auth");
  if (hasPermission(identity.permissions, "staff.read")) return next();
  if (identity.source === "employee" && hasPermission(identity.permissions, "idp.read")) {
    const mentees = await listCentralMentees(identity.personId);
    if (mentees.length > 0) return next();
  }
  return context.json(
    { error: { code: "forbidden", message: "You do not have permission to perform this action" } },
    403,
  );
});

const requireMentorCheckinAccess = createMiddleware<AppEnv>(async (context, next) => {
  const identity = context.get("auth");
  if (identity.role === "SUPER_ADMIN") return next();
  if (identity.source === "employee" && (await listCentralMentees(identity.personId)).length > 0) return next();
  return context.json({ error: { code: "forbidden", message: "Mentor or Super Admin access is required" } }, 403);
});

adminRoutes.get("/mentoring-checkins", requireMentorCheckinAccess, async (context) => {
  return context.json({ data: await listMentoringCheckins(context.get("auth")) });
});

adminRoutes.put("/mentoring-checkins", requireMentorCheckinAccess, zValidator("json", checkinInputSchema), async (context) => {
  try {
    const idempotencyKey = parseIdempotencyKey(context.req.header("Idempotency-Key"));
    if (!idempotencyKey) {
      return context.json({ error: { code: "invalid_idempotency_key", message: "A UUID Idempotency-Key header is required" } }, 400);
    }
    return context.json({ data: await saveMentoringCheckin(context.get("auth"), context.req.valid("json"), idempotencyKey) });
  } catch (error) {
    return context.json({ error: { code: "checkin_forbidden", message: error instanceof Error ? error.message : "Could not save check-in" } }, 403);
  }
});

async function canViewStaffMember(
  identity: AppEnv["Variables"]["auth"],
  viewer: Awaited<ReturnType<typeof lookupCentralEmployee>>,
  employee: { person_id: string; unit_id: string },
): Promise<boolean> {
  if (
    hasPermission(identity.permissions, "staff.read") &&
    canAccessStaffActivity(viewer, employee.unit_id, identity.role)
  ) return true;
  return isCentralMentorOf(identity.personId, employee.person_id);
}

const staffQuerySchema = paginationSchema.extend({
  q: z.string().trim().min(1).max(100).optional(),
  status: z.string().trim().min(1).max(50).optional(),
  allUnits: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});

const auditQuerySchema = paginationSchema.extend({
  personId: z.string().trim().min(1).max(191).optional(),
  action: z.enum(IdpAuditAction).optional(),
});

const importBatchQuerySchema = z.object({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});

const exportQuerySchema = z.object({
  format: z.enum(["csv", "xlsx"]).default("xlsx"),
});

const analyticsQueryFields = z.object({
  period: z.enum(DASHBOARD_PERIODS).default("yearly"),
  value: z.string().trim().min(1).max(32).optional(),
  unitId: z.string().trim().min(1).max(191).optional(),
});

function checkPeriodValue(
  value: { period: (typeof DASHBOARD_PERIODS)[number]; value?: string },
  context: z.RefinementCtx,
) {
  try {
    periodDateRange(value.period, value.value);
  } catch {
    context.addIssue({
      code: "custom",
      path: ["value"],
      message: "Period value does not match the selected period",
    });
  }
}

const analyticsQuerySchema = analyticsQueryFields.superRefine(checkPeriodValue);

const analyticsExportQuerySchema = analyticsQueryFields
  .extend({ format: z.enum(["xlsx", "pdf"]).default("xlsx") })
  .superRefine(checkPeriodValue);

const staffDocumentParamSchema = personParamSchema.extend(
  documentParamSchema.shape,
);

const importBodyLimit = bodyLimit({
  maxSize: 16 * 1024 * 1024,
  onError: (context) =>
    context.json(
      {
        error: {
          code: "payload_too_large",
          message: "The import file must not exceed 15 MB",
        },
      },
      413,
    ),
});

adminRoutes.get(
  "/idp-requests",
  requirePermission("idp.read"),
  zValidator("query", changeRequestListSchema),
  async (context) => {
    try {
      return context.json(
        await listReviewRequests(
          context.get("auth"),
          context.req.valid("query"),
        ),
      );
    } catch (error) {
      if (error instanceof ReviewForbiddenError) {
        return context.json(
          { error: { code: "review_forbidden", message: error.message } },
          403,
        );
      }
      throw error;
    }
  },
);

adminRoutes.get(
  "/analytics",
  requirePermission("staff.read"),
  zValidator("query", analyticsQuerySchema),
  async (context) => {
    const identity = context.get("auth");
    if (
      identity.role !== "ADMIN" &&
      identity.role !== "DIRECTOR" &&
      identity.role !== "SUPER_ADMIN"
    ) {
      return context.json(
        {
          error: {
            code: "analytics_forbidden",
            message: "Only Admin, Director, and Super Admin can view staff analytics",
          },
        },
        403,
      );
    }
    try {
      return context.json({
        data: await getAdminAnalytics(identity, context.req.valid("query")),
      });
    } catch (error) {
      if (error instanceof AdminAnalyticsScopeError) {
        return context.json(
          { error: { code: "analytics_scope_unavailable", message: error.message } },
          409,
        );
      }
      throw error;
    }
  },
);

function analyticsDownload(file: { data: Uint8Array; filename: string; contentType: string }) {
  return new Response(file.data, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="${file.filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

function analyticsExportError(error: unknown) {
  if (error instanceof AdminAnalyticsScopeError) {
    return { status: 409 as const, body: { error: { code: "analytics_scope_unavailable", message: error.message } } };
  }
  if (error instanceof AnalyticsExportTooLargeError) {
    return { status: 413 as const, body: { error: { code: "export_too_large", message: error.message } } };
  }
  return null;
}

adminRoutes.get(
  "/analytics/export",
  requirePermission("staff.read"),
  zValidator("query", analyticsExportQuerySchema),
  async (context) => {
    const identity = context.get("auth");
    if (
      identity.role !== "ADMIN" &&
      identity.role !== "DIRECTOR" &&
      identity.role !== "SUPER_ADMIN"
    ) {
      return context.json(
        {
          error: {
            code: "analytics_forbidden",
            message: "Only Admin, Director, and Super Admin can download staff analytics",
          },
        },
        403,
      );
    }
    const { format, period, value, unitId } = context.req.valid("query");
    try {
      return analyticsDownload(
        await exportAnalytics(identity, "staff", format, { period, value, unitId }),
      );
    } catch (error) {
      const handled = analyticsExportError(error);
      if (handled) return context.json(handled.body, handled.status);
      throw error;
    }
  },
);

adminRoutes.get(
  "/mentor-analytics/export",
  requireStaffReadOrMentor,
  zValidator("query", analyticsExportQuerySchema),
  async (context) => {
    const { format, period, value } = context.req.valid("query");
    try {
      return analyticsDownload(
        await exportAnalytics(context.get("auth"), "mentor", format, { period, value }),
      );
    } catch (error) {
      const handled = analyticsExportError(error);
      if (handled) return context.json(handled.body, handled.status);
      throw error;
    }
  },
);

adminRoutes.get(
  "/data-transfer/export",
  requirePermission("staff.read"),
  zValidator("query", exportQuerySchema),
  async (context) => {
    const identity = context.get("auth");
    if (
      identity.role !== "ADMIN" &&
      identity.role !== "DIRECTOR" &&
      identity.role !== "SUPER_ADMIN"
    ) {
      return context.json(
        {
          error: {
            code: "export_forbidden",
            message: "Only Admin, Director, and Super Admin can export IDP data",
          },
        },
        403,
      );
    }
    try {
      const format = context.req.valid("query").format;
      const data = await exportIdpData(identity, format);
      const date = new Date().toISOString().slice(0, 10);
      return new Response(data, {
        headers: {
          "Content-Type": format === "csv"
            ? "text/csv; charset=utf-8"
            : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="mws-idp-export-${date}.${format}"`,
          "Cache-Control": "no-store",
        },
      });
    } catch (error) {
      if (error instanceof DataTransferValidationError) {
        return context.json(
          { error: { code: "export_validation_failed", message: error.message } },
          400,
        );
      }
      throw error;
    }
  },
);

adminRoutes.post(
  "/data-transfer/preview",
  requirePermission("audit.read"),
  importBodyLimit,
  async (context) => {
    if (context.get("auth").role !== "SUPER_ADMIN") {
      return context.json(
        { error: { code: "import_forbidden", message: "Only Super Admin can import IDP data" } },
        403,
      );
    }
    const body = await context.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) {
      return context.json(
        { error: { code: "file_required", message: "Select a CSV or XLSX file" } },
        400,
      );
    }
    try {
      return context.json({
        data: await previewDataImport(context.get("auth"), file),
      });
    } catch (error) {
      if (error instanceof DataTransferValidationError) {
        return context.json(
          { error: { code: "import_validation_failed", message: error.message } },
          400,
        );
      }
      throw error;
    }
  },
);

adminRoutes.post(
  "/data-transfer/import",
  requirePermission("audit.read"),
  importBodyLimit,
  zValidator("query", importBatchQuerySchema),
  async (context) => {
    const identity = context.get("auth");
    if (identity.role !== "SUPER_ADMIN") {
      return context.json(
        { error: { code: "import_forbidden", message: "Only Super Admin can import IDP data" } },
        403,
      );
    }
    const body = await context.req.parseBody();
    const file = body.file;
    if (!(file instanceof File)) {
      return context.json(
        { error: { code: "file_required", message: "Select a CSV or XLSX file" } },
        400,
      );
    }
    try {
      const query = context.req.valid("query");
      return context.json({
        data: await importDataBatch(identity, file, query.offset, query.limit),
      });
    } catch (error) {
      if (error instanceof DataTransferValidationError) {
        return context.json(
          { error: { code: "import_validation_failed", message: error.message } },
          400,
        );
      }
      throw error;
    }
  },
);

adminRoutes.patch(
  "/idp-requests/:requestId",
  requirePermission("idp.read"),
  zValidator("param", changeRequestParamSchema),
  zValidator("json", changeRequestReviewSchema),
  async (context) => {
    try {
      const idempotencyKey = parseIdempotencyKey(
        context.req.header("Idempotency-Key"),
      );
      if (!idempotencyKey) {
        return context.json(
          { error: { code: "invalid_idempotency_key", message: "A UUID Idempotency-Key header is required" } },
          400,
        );
      }
      const data = await reviewChangeRequest(
        context.get("auth"),
        context.req.valid("param").requestId,
        context.req.valid("json"),
        idempotencyKey,
      );
      if (!data) {
        return context.json(
          { error: { code: "not_found", message: "Change request not found" } },
          404,
        );
      }
      return context.json({ data });
    } catch (error) {
      if (error instanceof ReviewForbiddenError) {
        return context.json(
          { error: { code: "review_forbidden", message: error.message } },
          403,
        );
      }
      if (error instanceof RequestNoLongerPendingError) {
        return context.json(
          { error: { code: "request_not_pending", message: error.message } },
          409,
        );
      }
      throw error;
    }
  },
);

adminRoutes.get(
  "/mentor-analytics",
  requireStaffReadOrMentor,
  zValidator("query", analyticsQuerySchema),
  async (context) => {
    const query = context.req.valid("query");
    return context.json({
      data: await getMentorAnalytics(context.get("auth"), {
        period: query.period,
        value: query.value,
      }),
    });
  },
);

adminRoutes.get(
  "/mentees",
  requireStaffReadOrMentor,
  async (context) => {
    const identity = context.get("auth");
    const mentees = await listCentralMentees(identity.personId);
    const activity = await getActivitySummaryByPersonIds(
      identity.organizationId,
      mentees.map((row) => row.mentee.person_id),
    );
    return context.json({
      data: mentees.map((row) => ({
        person_id: row.mentee.person_id,
        full_name: row.mentee.full_name,
        email: row.mentee.email,
        employee_id: row.mentee.employee_id,
        unit: row.mentee.unit?.name ?? null,
        unit_id: row.mentee.unit?.id ?? null,
        mentoredSince: row.started_at,
        idp: activity.get(row.mentee.person_id) ?? {
          entryCount: 0,
          durationMinutes: 0,
          lastUpdatedAt: null,
        },
      })),
    });
  },
);

adminRoutes.get(
  "/staff",
  requirePermission("staff.read"),
  zValidator("query", staffQuerySchema),
  async (context) => {
    const identity = context.get("auth");
    const query = context.req.valid("query");
    const viewer = await lookupCentralEmployee(identity.personId);
    const canViewAllDirectoryUnits = canAccessAllStaffUnits(identity.role);
    if (query.allUnits && !canViewAllDirectoryUnits) {
      return context.json(
        {
          error: {
            code: "staff_scope_forbidden",
            message: "Admins can only access staff from their own unit",
          },
        },
        403,
      );
    }
    const unitId = staffDirectoryUnitId(viewer, query.allUnits);
    if (unitId === null) {
      return context.json(
        {
          error: {
            code: "staff_unit_unavailable",
            message: "Your staff unit is not available in Central",
          },
        },
        409,
      );
    }
    const employees = await listCentralEmployees({
      page: query.page,
      size: query.pageSize,
      q: query.q,
      status: query.status,
      unitId,
    });
    const menteeIds = new Set(
      (await listCentralMenteesOrEmpty(identity.personId)).map((row) => row.mentee.person_id),
    );
    const canSee = (employee: { person_id: string; unit_id: string }) =>
      canAccessStaffActivity(viewer, employee.unit_id, identity.role) ||
      menteeIds.has(employee.person_id);
    const activityPersonIds = employees.data
      .filter(canSee)
      .map((employee) => employee.person_id);
    const activity = await getActivitySummaryByPersonIds(
      identity.organizationId,
      activityPersonIds,
    );

    return context.json({
      data: employees.data.map((employee) => ({
        ...employee,
        idp: canSee(employee)
          ? (activity.get(employee.person_id) ?? {
              entryCount: 0,
              durationMinutes: 0,
              lastUpdatedAt: null,
            })
          : null,
      })),
      paging: {
        page: employees.paging.current_page,
        pageSize: employees.paging.size,
        total: employees.paging.total_item,
        totalPages: employees.paging.total_page,
      },
    });
  },
);

adminRoutes.get(
  "/staff/:personId/activities",
  requireStaffReadOrMentor,
  zValidator("param", personParamSchema),
  zValidator("query", idpListQuerySchema),
  async (context) => {
    const identity = context.get("auth");
    const personId = context.req.valid("param").personId;
    const [employee, viewer] = await Promise.all([
      lookupCentralEmployee(personId),
      lookupCentralEmployee(identity.personId),
    ]);
    if (!employee) {
      return context.json(
        { error: { code: "not_found", message: "Staff member not found" } },
        404,
      );
    }
    if (!(await canViewStaffMember(identity, viewer, employee))) {
      return context.json(
        {
          error: {
            code: "staff_unit_forbidden",
            message: "You can only access staff activities from your own unit or your mentees",
          },
        },
        403,
      );
    }
    const result = await listEntriesForPerson(
      identity,
      personId,
      context.req.valid("query"),
    );
    await recordStaffActivitiesViewAudit(identity, {
      personId,
      email: employee.email,
      name: employee.full_name,
      unit: employee.unit,
    });
    return context.json({ employee, ...result });
  },
);

adminRoutes.get(
  "/staff/:personId/analytics",
  requireStaffReadOrMentor,
  zValidator("param", personParamSchema),
  zValidator("query", analyticsQuerySchema),
  async (context) => {
    const identity = context.get("auth");
    const personId = context.req.valid("param").personId;
    const [employee, viewer] = await Promise.all([
      lookupCentralEmployee(personId),
      lookupCentralEmployee(identity.personId),
    ]);
    if (!employee) {
      return context.json(
        { error: { code: "not_found", message: "Staff member not found" } },
        404,
      );
    }
    if (!(await canViewStaffMember(identity, viewer, employee))) {
      return context.json(
        {
          error: {
            code: "staff_unit_forbidden",
            message: "You can only access staff analytics from your permitted units",
          },
        },
        403,
      );
    }
    const query = context.req.valid("query");
    return context.json({
      data: await getStaffAnalytics(identity, employee, {
        period: query.period,
        value: query.value,
      }),
    });
  },
);

adminRoutes.get(
  "/staff/:personId/activities/:id/documents/:documentId/download",
  requireStaffReadOrMentor,
  zValidator("param", staffDocumentParamSchema),
  async (context) => {
    const identity = context.get("auth");
    const params = context.req.valid("param");
    const [employee, viewer] = await Promise.all([
      lookupCentralEmployee(params.personId),
      lookupCentralEmployee(identity.personId),
    ]);
    if (!employee) {
      return context.json(
        { error: { code: "not_found", message: "Staff member not found" } },
        404,
      );
    }
    if (!(await canViewStaffMember(identity, viewer, employee))) {
      return context.json(
        {
          error: {
            code: "staff_unit_forbidden",
            message: "You can only access staff documents from your permitted units",
          },
        },
        403,
      );
    }
    const document = await downloadDocumentForPerson(
      identity,
      params.personId,
      params.id,
      params.documentId,
    );
    if (!document) {
      return context.json(
        { error: { code: "not_found", message: "Document not found" } },
        404,
      );
    }
    context.header("Content-Type", document.mimeType);
    context.header(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(document.originalName)}`,
    );
    context.header("Cache-Control", "private, no-store");
    return context.body(document.data.buffer as ArrayBuffer);
  },
);

adminRoutes.get(
  "/audit-logs",
  requirePermission("audit.read"),
  zValidator("query", auditQuerySchema),
  async (context) => {
    const result = await listAuditLogs(
      context.get("auth"),
      context.req.valid("query"),
    );
    return context.json(result);
  },
);

export default adminRoutes;
