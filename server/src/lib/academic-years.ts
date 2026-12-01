import {
  centralApiBase,
  centralApiToken,
  centralRequestTimeoutMs,
} from "./central-config";
import { CentralUnavailableError } from "./central-access";

export type CentralAcademicYear = {
  academicYearId: string;
  academicYear: string;
  startDate: string;
  endDate: string | null;
};

type CentralAcademicYearResponse = {
  success: boolean;
  data: Array<{
    academic_year_id: string;
    academic_year: string;
    start_date: string;
    end_date: string | null;
  }>;
};

let cache: { data: CentralAcademicYear[]; expiresAt: number } | null = null;

export async function listCentralAcademicYears(): Promise<CentralAcademicYear[]> {
  if (cache && cache.expiresAt > Date.now()) return cache.data;
  let response: Response;
  try {
    response = await fetch(
      new URL(`${centralApiBase()}/api/internal/academic-years`),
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
  const payload = (await response.json()) as CentralAcademicYearResponse;
  if (!payload.success || !Array.isArray(payload.data)) {
    throw new CentralUnavailableError("Central academic-year response is invalid");
  }
  const data = payload.data.map((year) => ({
    academicYearId: year.academic_year_id,
    academicYear: year.academic_year,
    startDate: year.start_date,
    endDate: year.end_date,
  }));
  cache = { data, expiresAt: Date.now() + 5 * 60 * 1_000 };
  return data;
}

export async function requireCentralAcademicYear(academicYearId: string) {
  return (await listCentralAcademicYears()).find(
    (year) => year.academicYearId === academicYearId,
  ) ?? null;
}
