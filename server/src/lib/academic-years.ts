import {
  centralInternalApiBase,
  centralApiToken,
  centralRequestTimeoutMs,
} from "./central-config";
import { CentralUnavailableError } from "./central-access";
import type { AcademicCalendar } from "./dashboard";
import { z } from "zod";

export type CentralAcademicYear = AcademicCalendar & {
  academicYearId: string;
  status?: "ACTIVE" | "COMPLETED" | "UPCOMING";
  semesters: Array<AcademicCalendar["semesters"][number] & {
    semesterId: string;
  }>;
};

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return (
      !Number.isNaN(date.getTime()) &&
      date.toISOString().slice(0, 10) === value
    );
  });

const centralAcademicYearResponseSchema = z.object({
  success: z.literal(true),
  data: z
    .array(
      z
        .object({
          academic_year_id: z.string().trim().min(1).max(191),
          academic_year: z.string().regex(/^(\d{4})\/(\d{4})$/),
          status: z.enum(["ACTIVE", "COMPLETED", "UPCOMING"]).optional(),
          start_date: isoDateSchema,
          end_date: isoDateSchema.nullable(),
          semesters: z
            .array(
              z.object({
                semester_id: z.string().trim().min(1).max(191),
                name: z.string().trim().min(1).max(100),
                position: z.number().int().min(1).max(10),
                start_date: isoDateSchema,
                end_date: isoDateSchema,
              }),
            )
            .max(10)
            .default([]),
        })
        .superRefine((year, context) => {
        const first = Number(year.academic_year.slice(0, 4));
        const second = Number(year.academic_year.slice(5));
        if (second !== first + 1) {
          context.addIssue({
            code: "custom",
            path: ["academic_year"],
            message: "Academic year must contain consecutive years",
          });
        }
        if (year.end_date && year.end_date < year.start_date) {
          context.addIssue({
            code: "custom",
            path: ["end_date"],
            message: "Academic year ends before it starts",
          });
        }
        const positions = year.semesters.map((semester) => semester.position);
        if (new Set(positions).size !== positions.length) {
          context.addIssue({
            code: "custom",
            path: ["semesters"],
            message: "Academic year contains duplicate semester positions",
          });
        }
        year.semesters.forEach((semester, index) => {
          if (
            semester.end_date < semester.start_date ||
            semester.start_date < year.start_date ||
            (year.end_date !== null && semester.end_date > year.end_date)
          ) {
            context.addIssue({
              code: "custom",
              path: ["semesters", index],
              message: "Semester dates must be inside the academic year",
            });
          }
        });
        }),
    )
    .min(1)
    // Central exposes the full academic-year history, not only the current
    // and immediately previous years.
    .max(100),
});

let cache: { data: CentralAcademicYear[]; expiresAt: number } | null = null;

export function parseCentralAcademicYears(
  payload: unknown,
): CentralAcademicYear[] {
  const parsed = centralAcademicYearResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new CentralUnavailableError("Central academic-year response is invalid");
  }
  return parsed.data.data.map((year) => {
    const semesters = year.semesters
      .filter(
        (semester): semester is typeof semester & { position: 1 | 2 } =>
          semester.position === 1 || semester.position === 2,
      )
      .map((semester) => ({
        semesterId: semester.semester_id,
        name: semester.name,
        position: semester.position,
        startDate: semester.start_date,
        endDate: semester.end_date,
      }))
      .sort((left, right) => left.position - right.position);
    return {
      academicYearId: year.academic_year_id,
      academicYear: year.academic_year,
      ...(year.status ? { status: year.status } : {}),
      startDate: year.start_date,
      endDate:
        year.end_date ??
        semesters.at(-1)?.endDate ??
        `${year.academic_year.slice(5)}-06-30`,
      semesters,
    };
  });
}

export async function listCentralAcademicYears(): Promise<CentralAcademicYear[]> {
  if (cache && cache.expiresAt > Date.now()) return cache.data;
  let response: Response;
  try {
    response = await fetch(
      new URL(`${centralInternalApiBase()}/academic-years`),
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${centralApiToken()}`,
        },
        signal: AbortSignal.timeout(centralRequestTimeoutMs()),
      },
    );
  } catch (error) {
    console.error("[central-data] Academic-year lookup failed", error);
    throw new CentralUnavailableError();
  }
  if (!response.ok) {
    console.error(
      `[central-data] Academic-year lookup failed (status ${response.status})`,
    );
    throw new CentralUnavailableError();
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new CentralUnavailableError(
      "Central academic-year response is invalid",
    );
  }
  let data: CentralAcademicYear[];
  try {
    data = parseCentralAcademicYears(payload);
  } catch {
    console.error("[central-data] Academic-year response validation failed");
    throw new CentralUnavailableError("Central academic-year response is invalid");
  }
  cache = { data, expiresAt: Date.now() + 5 * 60 * 1_000 };
  return data;
}

export async function academicYearForDate(date: Date) {
  const calendars = await listCentralAcademicYears();
  const time = date.getTime();
  const calendar = calendars.find((item) => {
    const start = new Date(`${item.startDate}T00:00:00+07:00`).getTime();
    const end = new Date(`${item.endDate}T23:59:59.999+07:00`).getTime();
    return time >= start && time <= end;
  });
  return calendar
    ? { academicYearId: calendar.academicYearId, academicYearName: calendar.academicYear }
    : { academicYearId: null, academicYearName: null };
}
