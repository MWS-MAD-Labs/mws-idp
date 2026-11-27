import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../lib/auth";
import {
  canAccessAllStaffUnits,
  canAccessStaffUnit,
  listCentralEmployees,
  lookupCentralEmployee,
  staffDirectoryUnitId,
} from "../lib/central-access";
import {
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
});

adminRoutes.get(
  "/staff",
  requirePermission("staff.read"),
  zValidator("query", staffQuerySchema),
  async (context) => {
    const identity = context.get("auth");
    const query = context.req.valid("query");
    if (query.allUnits && !canAccessAllStaffUnits(identity.role)) {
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
    const employee = query.allUnits
      ? null
      : await lookupCentralEmployee(identity.personId);
    const unitId = staffDirectoryUnitId(employee, query.allUnits);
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
    const activity = await getActivitySummaryByPersonIds(
      identity.organizationId,
      employees.data.map((employee) => employee.person_id),
    );

    return context.json({
      data: employees.data.map((employee) => ({
        ...employee,
        idp: activity.get(employee.person_id) ?? {
          entryCount: 0,
          durationMinutes: 0,
          lastUpdatedAt: null,
        },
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
      canAccessAllStaffUnits(identity.role)
        ? Promise.resolve(null)
        : lookupCentralEmployee(identity.personId),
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
      if (!canAccessStaffUnit(identity.role, viewerUnitId, employee.unit_id)) {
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
