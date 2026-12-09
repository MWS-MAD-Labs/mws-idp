import { IdpCategory } from "../generated/prisma/enums";

export const DASHBOARD_PERIODS = [
  "weekly",
  "monthly",
  "semester",
  "yearly",
] as const;

export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];
export type DashboardStatus = "green" | "yellow" | "red" | "none";

export type AcademicCalendarSemester = {
  name: string;
  position: 1 | 2;
  startDate: string;
  endDate: string;
};

export type AcademicCalendar = {
  academicYear: string;
  status?: "ACTIVE" | "COMPLETED" | "UPCOMING";
  startDate: string;
  endDate: string;
  semesters: AcademicCalendarSemester[];
};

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

function academicCalendarRange(startDate: string, endDate: string) {
  const start = parseIsoDate(startDate);
  const endInclusive = parseIsoDate(endDate);
  return {
    start: toInstant(start),
    end: toInstant(shiftDays(endInclusive, 1)),
  };
}

function academicCalendarForDate(
  date: Date,
  calendars: AcademicCalendar[],
): AcademicCalendar | undefined {
  return calendars.find((calendar) => {
    const range = academicCalendarRange(calendar.startDate, calendar.endDate);
    return range.start <= date && date < range.end;
  });
}

function academicSemesterForDate(
  date: Date,
  calendar: AcademicCalendar,
): AcademicCalendarSemester | undefined {
  const sorted = [...calendar.semesters].sort(
    (left, right) => left.startDate.localeCompare(right.startDate),
  );
  const current = sorted.find((semester) => {
    const range = academicCalendarRange(semester.startDate, semester.endDate);
    return range.start <= date && date < range.end;
  });
  if (current) return current;
  return sorted.find(
    (semester) =>
      academicCalendarRange(semester.startDate, semester.endDate).start > date,
  ) ?? sorted.at(-1);
}

function centralPeriodRange(
  period: DashboardPeriod,
  selectedValue: string,
  calendars: AcademicCalendar[],
): { start: Date; end: Date; value: string } | null {
  if (period !== "yearly" && period !== "semester") return null;
  const match = /^(\d{4}\/\d{4})(?:-S([12]))?$/.exec(selectedValue);
  if (!match) return null;
  const calendar = calendars.find((item) => item.academicYear === match[1]);
  if (!calendar) return null;
  if (period === "yearly" && !match[2]) {
    return {
      ...academicCalendarRange(calendar.startDate, calendar.endDate),
      value: calendar.academicYear,
    };
  }
  if (period === "semester" && match[2]) {
    const position = Number(match[2]);
    const semester = calendar.semesters.find(
      (item) => item.position === position,
    );
    if (semester) {
      return {
        ...academicCalendarRange(semester.startDate, semester.endDate),
        value: `${calendar.academicYear}-S${semester.position}`,
      };
    }
  }
  return null;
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
  calendars: AcademicCalendar[] = [],
): string {
  const value = calendarDate(date);
  if (period === "weekly") return isoDate(mondayOf(value));
  if (period === "monthly") {
    return `${value.year}-${String(value.month).padStart(2, "0")}`;
  }
  const centralCalendar = academicCalendarForDate(date, calendars);
  const year = centralCalendar?.academicYear ?? academicYear(date);
  if (period === "semester") {
    if (centralCalendar) {
      const centralSemester = academicSemesterForDate(date, centralCalendar);
      if (centralSemester) return `${year}-S${centralSemester.position}`;
    }
    return `${year}-S${value.month >= 7 ? 1 : 2}`;
  }
  return year;
}

export function periodDateRange(
  period: DashboardPeriod,
  selectedValue?: string,
  calendars: AcademicCalendar[] = [],
): { start: Date; end: Date; value: string } {
  const value =
    selectedValue ?? periodValueForDate(period, new Date(), calendars);
  const centralRange = centralPeriodRange(period, value, calendars);
  if (centralRange) return centralRange;

  if (period === "weekly") {
    const startDate = mondayOf(parseIsoDate(value));
    return {
      start: toInstant(startDate),
      end: toInstant(shiftDays(startDate, 7)),
      value: isoDate(startDate),
    };
  }

  if (period === "monthly") {
    const match = /^(\d{4})-(\d{2})$/.exec(value);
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

  const match = /^(\d{4})\/(\d{4})(?:-S([12]))?$/.exec(value);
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

export function periodLabel(
  period: DashboardPeriod,
  value: string,
  calendars: AcademicCalendar[] = [],
): string {
  const range = periodDateRange(period, value, calendars);
  if (period === "weekly") {
    const endInclusive = new Date(range.end.getTime() - 1);
    const format = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    return `${format.format(range.start)} – ${format.format(endInclusive)}`;
  }
  if (period === "monthly") {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      month: "long",
      year: "numeric",
    }).format(range.start);
  }
  if (period === "semester") {
    const match = /^(\d{4}\/\d{4})-S([12])$/.exec(value);
    const calendar = match
      ? calendars.find((item) => item.academicYear === match[1])
      : undefined;
    const semester = match
      ? calendar?.semesters.find((item) => item.position === Number(match[2]))
      : undefined;
    return `${semester?.name ?? (value.endsWith("S1") ? "Semester 1" : "Semester 2")} · ${value.slice(0, 9)}`;
  }
  return `Academic Year ${value}`;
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
