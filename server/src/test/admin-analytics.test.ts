import { describe, expect, it } from "bun:test";
import { IdpCategory } from "../generated/prisma/enums";
import { buildAdminAnalyticsSnapshot } from "../services/admin-analytics-service";

describe("admin analytics aggregation", () => {
  it("summarizes participation, categories, trends, and inactive staff", () => {
    const result = buildAdminAnalyticsSnapshot(
      [
        { person_id: "p1", email: "one@example.com", full_name: "One", unit: "Primary", unit_id: "u1" },
        { person_id: "p2", email: "two@example.com", full_name: "Two", unit: "Primary", unit_id: "u1" },
        { person_id: "p3", email: "three@example.com", full_name: "Three", unit: "Secondary", unit_id: "u2" },
      ],
      [
        { centralPersonId: "p1", category: IdpCategory.CAREER, durationMinutes: 120, createdAt: new Date("2026-07-10T02:00:00.000Z") },
        { centralPersonId: "p1", category: IdpCategory.MENTAL_HEALTH, durationMinutes: 60, createdAt: new Date("2026-08-10T02:00:00.000Z") },
        { centralPersonId: "p2", category: IdpCategory.CAREER, durationMinutes: 30, createdAt: new Date("2026-08-11T02:00:00.000Z") },
      ],
      {
        start: new Date("2026-06-30T17:00:00.000Z"),
        end: new Date("2027-06-30T17:00:00.000Z"),
      },
    );

    expect(result.summary).toEqual({
      totalStaff: 3,
      participatingStaff: 2,
      participationRate: 66.67,
      totalEntries: 3,
      totalDurationMinutes: 210,
      averageMinutesPerParticipant: 105,
    });
    expect(result.categories.find((item) => item.category === "career")).toEqual({
      category: "career",
      entries: 2,
      durationMinutes: 150,
      staffCount: 2,
    });
    expect(result.trend.find((item) => item.key === "2026-08")).toMatchObject({
      entries: 2,
      durationMinutes: 90,
      participatingStaff: 2,
    });
    expect(result.staff.find((item) => item.personId === "p3")).toMatchObject({
      entries: 0,
      durationMinutes: 0,
      lastActivity: null,
    });
  });
});
