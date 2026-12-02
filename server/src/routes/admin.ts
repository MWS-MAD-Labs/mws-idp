import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../lib/auth";
import {
  canAccessAllStaffActivities,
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
    const canViewAllActivities = canAccessAllStaffActivities(viewer);
    const canViewAllDirectoryUnits =
      canAccessAllStaffUnits(identity.role) || canViewAllActivities;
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
      .filter((employee) => canAccessStaffActivity(viewer, employee.unit_id))
      .map((employee) => employee.person_id);
    const activity = await getActivitySummaryByPersonIds(
      identity.organizationId,
      activityPersonIds,
    );

    return context.json({
      data: employees.data.map((employee) => ({
        ...employee,
        idp: canAccessStaffActivity(viewer, employee.unit_id)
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
    if (!canAccessAllStaffActivities(viewer)) {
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
      if (!canAccessStaffActivity(viewer, employee.unit_id)) {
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
