import type { DashboardPeriod, DashboardPeriods } from "./dashboard";
import type { IdpCategory } from "./idp";

export type AnalyticsCategory = {
  category: IdpCategory;
  entries: number;
  durationMinutes: number;
  staffCount: number;
};

export type AnalyticsTrend = {
  key: string;
  label: string;
  entries: number;
  durationMinutes: number;
  participatingStaff: number;
};

export type AnalyticsStaff = {
  personId: string;
  name: string;
  email: string;
  unit: string;
  unitId: string;
  entries: number;
  durationMinutes: number;
  lastActivity: string | null;
  categories: Record<
    IdpCategory,
    { entries: number; durationMinutes: number }
  >;
};

export type AdminAnalyticsData = {
  summary: {
    totalStaff: number;
    participatingStaff: number;
    participationRate: number;
    totalEntries: number;
    totalDurationMinutes: number;
    averageMinutesPerParticipant: number;
  };
  categories: AnalyticsCategory[];
  trend: AnalyticsTrend[];
  staff: AnalyticsStaff[];
  scope: {
    allUnits: boolean;
    canFilterUnits: boolean;
    unitId: string | null;
    units: Array<{ id: string; label: string }>;
    label: string;
  };
  period: {
    type: DashboardPeriod;
    value: string;
    label: string;
    start: string;
    end: string;
  };
  periods: DashboardPeriods;
};

