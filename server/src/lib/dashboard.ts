import { IdpCategory } from "../generated/prisma/enums";

export const DASHBOARD_PERIODS = [
  "weekly",
  "monthly",
  "semester",
  "yearly",
] as const;

export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];
export type DashboardStatus = "green" | "yellow" | "red" | "none";

export const YEARLY_TARGET_HOURS: Record<IdpCategory, number> = {
  CAREER: 200,
  PHYSICAL_HEALTH: 25,
  SPIRITUALITY: 25,
  MENTAL_HEALTH: 25,
  COMMUNITY_INVOLVEMENT: 25,
};

export const PERIOD_DIVISORS: Record<DashboardPeriod, number> = {
  weekly: 52,
  monthly: 12,
  semester: 2,
  yearly: 1,
};

const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1_000;
const DAY_MS = 24 * 60 * 60 * 1_000;

type CalendarDate = { year: number; month: number; day: number };

function calendarDate(date: Date): CalendarDate {
  const values = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(values.find((value) => value.type === type)?.value);
  return { year: part("year"), month: part("month"), day: part("day") };
}

function toInstant(value: CalendarDate): Date {
  return new Date(
    Date.UTC(value.year, value.month - 1, value.day) - JAKARTA_OFFSET_MS,
  );
}

function shiftDays(value: CalendarDate, days: number): CalendarDate {
  const shifted = new Date(Date.UTC(value.year, value.month - 1, value.day + days));
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

function isoDate(value: CalendarDate): string {
  return `${value.year}-${String(value.month).padStart(2, "0")}-${String(value.day).padStart(2, "0")}`;
}

function parseIsoDate(value: string): CalendarDate {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error("Invalid weekly period");
  const parsed = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
  const verified = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  if (
    verified.getUTCFullYear() !== parsed.year ||
    verified.getUTCMonth() + 1 !== parsed.month ||
    verified.getUTCDate() !== parsed.day
  ) {
    throw new Error("Invalid weekly period");
  }
  return parsed;
}

function mondayOf(value: CalendarDate): CalendarDate {
  const day = new Date(Date.UTC(value.year, value.month - 1, value.day)).getUTCDay();
  return shiftDays(value, -((day + 6) % 7));
}

export function academicYear(date: Date): string {
  const value = calendarDate(date);
  const startYear = value.month >= 7 ? value.year : value.year - 1;
  return `${startYear}/${startYear + 1}`;
}

export function periodValueForDate(
  period: DashboardPeriod,
  date: Date,
): string {
  const value = calendarDate(date);
  if (period === "weekly") return isoDate(mondayOf(value));
  if (period === "monthly") {
    return `${value.year}-${String(value.month).padStart(2, "0")}`;
  }
  const year = academicYear(date);
  if (period === "semester") {
    return `${year}-S${value.month >= 7 ? 1 : 2}`;
  }
  return year;
}

export function periodDateRange(
  period: DashboardPeriod,
  selectedValue = periodValueForDate(period, new Date()),
): { start: Date; end: Date; value: string } {
  if (period === "weekly") {
    const startDate = mondayOf(parseIsoDate(selectedValue));
    return {
      start: toInstant(startDate),
      end: toInstant(shiftDays(startDate, 7)),
      value: isoDate(startDate),
    };
  }

  if (period === "monthly") {
    const match = /^(\d{4})-(\d{2})$/.exec(selectedValue);
    if (!match) throw new Error("Invalid monthly period");
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) throw new Error("Invalid monthly period");
    const next = month === 12
      ? { year: year + 1, month: 1, day: 1 }
      : { year, month: month + 1, day: 1 };
    return {
      start: toInstant({ year, month, day: 1 }),
      end: toInstant(next),
      value: `${year}-${String(month).padStart(2, "0")}`,
    };
  }

  const match = /^(\d{4})\/(\d{4})(?:-S([12]))?$/.exec(selectedValue);
  if (!match || Number(match[2]) !== Number(match[1]) + 1) {
    throw new Error(`Invalid ${period} period`);
  }
  const startYear = Number(match[1]);
  if (period === "semester") {
    const semester = Number(match[3]);
    if (semester === 1) {
      return {
        start: toInstant({ year: startYear, month: 7, day: 1 }),
        end: toInstant({ year: startYear + 1, month: 1, day: 1 }),
        value: `${startYear}/${startYear + 1}-S1`,
      };
    }
    if (semester === 2) {
      return {
        start: toInstant({ year: startYear + 1, month: 1, day: 1 }),
        end: toInstant({ year: startYear + 1, month: 7, day: 1 }),
        value: `${startYear}/${startYear + 1}-S2`,
      };
    }
    throw new Error("Invalid semester period");
  }
  if (match[3]) throw new Error("Invalid yearly period");
  return {
    start: toInstant({ year: startYear, month: 7, day: 1 }),
    end: toInstant({ year: startYear + 1, month: 7, day: 1 }),
    value: `${startYear}/${startYear + 1}`,
  };
}

export function periodLabel(period: DashboardPeriod, value: string): string {
  const range = periodDateRange(period, value);
  if (period === "weekly") {
    const endInclusive = new Date(range.end.getTime() - 1);
    const format = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return `${format.format(range.start)} – ${format.format(endInclusive)}`;
  }
  if (period === "monthly") {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      month: "long",
      year: "numeric",
    }).format(range.start);
  }
  if (period === "semester") {
    return `${value.endsWith("S1") ? "Semester 1" : "Semester 2"} · ${value.slice(0, 9)}`;
  }
  return `Tahun Akademik ${value}`;
}

export function dashboardStatus(
  lastUpdate: Date | null,
  now = new Date(),
): DashboardStatus {
  if (!lastUpdate) return "none";
  const lastDay = toInstant(calendarDate(lastUpdate)).getTime();
  const today = toInstant(calendarDate(now)).getTime();
  const age = Math.max(0, Math.floor((today - lastDay) / DAY_MS));
  if (age < 7) return "green";
  if (age < 14) return "yellow";
  return "red";
}
