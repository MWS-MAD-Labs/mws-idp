import type { IdpCategory } from "./idp";

export type DashboardPeriod = "weekly" | "monthly" | "semester" | "yearly";
export type DashboardStatus = "green" | "yellow" | "red" | "none";

export type DashboardSummaryItem = {
  achieved: number;
  target: number;
  rate: number;
  submissions: number;
  lastUpdate: string | null;
  status: DashboardStatus;
};

export type DashboardData = {
  summary: Record<IdpCategory, DashboardSummaryItem>;
  isAggregate: boolean;
  period: {
    type: DashboardPeriod;
    value: string;
    label: string;
    start: string;
    end: string;
  };
};

export type DashboardPeriods = {
  current: Record<DashboardPeriod, string>;
  options: Record<
    DashboardPeriod,
    Array<{ value: string; label: string; status?: "active" | "completed" | "upcoming" }>
  >;
};

export const dashboardPeriodLabels: Record<DashboardPeriod, string> = {
  weekly: "Weekly",
  monthly: "Monthly",
  semester: "Semester",
  yearly: "Yearly",
};

export const dashboardPeriods = Object.keys(
  dashboardPeriodLabels,
) as DashboardPeriod[];

export const categoryColors: Record<IdpCategory, string> = {
  career: "var(--category-career)",
  "physical-health": "var(--category-physical)",
  spirituality: "var(--category-spirituality)",
  "mental-health": "var(--category-mental)",
  community: "var(--category-community)",
};
