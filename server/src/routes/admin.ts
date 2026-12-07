import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import type { AppEnv } from "../lib/auth";
import {
  canAccessAllStaffUnits,
  canAccessStaffActivity,
  listCentralEmployees,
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
  getStaffAnalytics,
} from "../services/admin-analytics-service";
import { DASHBOARD_PERIODS, periodDateRange } from "../lib/dashboard";
import { downloadDocumentForPerson } from "../services/document-service";

const adminRoutes = new Hono<AppEnv>();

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

const analyticsQuerySchema = z
  .object({
    period: z.enum(DASHBOARD_PERIODS).default("yearly"),
    value: z.string().trim().min(1).max(32).optional(),
    unitId: z.string().trim().min(1).max(191).optional(),
  })
  .superRefine((value, context) => {
    try {
      periodDateRange(value.period, value.value);
    } catch {
      context.addIssue({
        code: "custom",
        path: ["value"],
        message: "Period value does not match the selected period",
      });
    }
  });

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
    const activityPersonIds = employees.data
      .filter((employee) =>
        canAccessStaffActivity(viewer, employee.unit_id, identity.role)
      )
      .map((employee) => employee.person_id);
    const activity = await getActivitySummaryByPersonIds(
      identity.organizationId,
      activityPersonIds,
    );

    return context.json({
      data: employees.data.map((employee) => ({
        ...employee,
        idp: canAccessStaffActivity(viewer, employee.unit_id, identity.role)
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
  requirePermission("staff.read"),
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
    if (!canAccessAllStaffUnits(identity.role)) {
      const viewerUnitId = staffDirectoryUnitId(viewer, false);
      if (!viewerUnitId) {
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
      if (!canAccessStaffActivity(viewer, employee.unit_id, identity.role)) {
        return context.json(
          {
            error: {
              code: "staff_unit_forbidden",
              message: "You can only access staff activities from your own unit",
            },
          },
          403,
        );
      }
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
  requirePermission("staff.read"),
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
    if (!canAccessStaffActivity(viewer, employee.unit_id, identity.role)) {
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
  requirePermission("staff.read"),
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
    if (!canAccessStaffActivity(viewer, employee.unit_id, identity.role)) {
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
