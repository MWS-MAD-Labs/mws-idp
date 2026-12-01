import { describe, expect, it } from "bun:test";
import { parseCentralAcademicYears } from "../lib/academic-years";
import { CentralUnavailableError } from "../lib/central-access";

const response = {
  success: true,
  data: [
    {
      academic_year_id: "year-2026",
      academic_year: "2026/2027",
      start_date: "2026-07-13",
      end_date: "2027-06-25",
      semesters: [
        {
          semester_id: "semester-2",
          name: "Term 2",
          position: 2,
          start_date: "2027-01-04",
          end_date: "2027-06-25",
        },
        {
          semester_id: "semester-1",
          name: "Term 1",
          position: 1,
          start_date: "2026-07-13",
          end_date: "2026-12-18",
        },
      ],
    },
  ],
};

describe("Central academic-year contract", () => {
  it("maps and orders the active Central calendar", () => {
    expect(parseCentralAcademicYears(response)).toEqual([
      {
        academicYearId: "year-2026",
        academicYear: "2026/2027",
        startDate: "2026-07-13",
        endDate: "2027-06-25",
        semesters: [
          {
            semesterId: "semester-1",
            name: "Term 1",
            position: 1,
            startDate: "2026-07-13",
            endDate: "2026-12-18",
          },
          {
            semesterId: "semester-2",
            name: "Term 2",
            position: 2,
            startDate: "2027-01-04",
            endDate: "2027-06-25",
          },
        ],
      },
    ]);
  });

  it("uses the last Central semester end for an open-ended active year", () => {
    const openEnded = {
      ...response,
      data: response.data.map((year) => ({ ...year, end_date: null })),
    };
    expect(parseCentralAcademicYears(openEnded)[0]?.endDate).toBe("2027-06-25");
  });

  it("accepts an incomplete semester setup without blocking the dashboard", () => {
    const result = parseCentralAcademicYears({
      success: true,
      data: [
        {
          ...response.data[0],
          semesters: response.data[0]!.semesters.slice(0, 1),
        },
      ],
    });
    expect(result[0]?.semesters).toHaveLength(1);

    const withoutSemesters = parseCentralAcademicYears({
      success: true,
      data: [
        {
          academic_year_id: "year-2026",
          academic_year: "2026/2027",
          start_date: "2026-07-01",
          end_date: "2027-06-30",
        },
      ],
    });
    expect(withoutSemesters[0]?.semesters).toEqual([]);
  });

  it("rejects an empty or malformed Central calendar", () => {
    expect(() =>
      parseCentralAcademicYears({ success: true, data: [] }),
    ).toThrow(CentralUnavailableError);
    expect(() =>
      parseCentralAcademicYears({
        success: true,
        data: [{ ...response.data[0], start_date: "2026-02-30" }],
      }),
    ).toThrow(CentralUnavailableError);
  });
});
