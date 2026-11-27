import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../lib/auth";
import { DASHBOARD_PERIODS, periodDateRange } from "../lib/dashboard";
import { zValidator } from "../lib/validation";
import { requirePermission } from "../middleware/permission";
import {
  getOwnDashboard,
  getOwnDashboardPeriods,
} from "../services/idp-service";

const dashboardRoutes = new Hono<AppEnv>();

const dashboardQuerySchema = z
  .object({
    period: z.enum(DASHBOARD_PERIODS).default("yearly"),
    value: z.string().trim().min(1).max(32).optional(),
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

const periodsQuerySchema = z.object({
  scope: z.literal("me").default("me"),
});

dashboardRoutes.get(
  "/me",
  requirePermission("dashboard.read"),
  zValidator("query", dashboardQuerySchema),
  async (context) => {
    const data = await getOwnDashboard(
      context.get("auth"),
      context.req.valid("query"),
    );
    return context.json({ data });
  },
);

dashboardRoutes.get(
  "/periods",
  requirePermission("dashboard.read"),
  zValidator("query", periodsQuerySchema),
  async (context) => {
    const data = await getOwnDashboardPeriods(context.get("auth"));
    return context.json({ data });
  },
);

export default dashboardRoutes;
