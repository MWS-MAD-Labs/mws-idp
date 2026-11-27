import { describe, expect, it } from "bun:test";
import {
  PERIOD_DIVISORS,
  YEARLY_TARGET_HOURS,
  academicYear,
  dashboardStatus,
  periodDateRange,
  periodValueForDate,
} from "../lib/dashboard";

describe("dashboard period helpers", () => {
  it("rolls the academic year over at July in Jakarta", () => {
    expect(academicYear(new Date("2026-06-30T16:59:59.000Z"))).toBe(
      "2025/2026",
    );
    expect(academicYear(new Date("2026-06-30T17:00:00.000Z"))).toBe(
      "2026/2027",
    );
  });

  it("uses Monday through Sunday for weekly ranges across a year boundary", () => {
    const range = periodDateRange("weekly", "2026-01-01");
    expect(range.value).toBe("2025-12-29");
    expect(range.start.toISOString()).toBe("2025-12-28T17:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-01-04T17:00:00.000Z");
  });

  it("calculates both semester boundaries in an academic year", () => {
    const first = periodDateRange("semester", "2026/2027-S1");
    expect(first.start.toISOString()).toBe("2026-06-30T17:00:00.000Z");
    expect(first.end.toISOString()).toBe("2026-12-31T17:00:00.000Z");

    const second = periodDateRange("semester", "2026/2027-S2");
    expect(second.start.toISOString()).toBe("2026-12-31T17:00:00.000Z");
    expect(second.end.toISOString()).toBe("2027-06-30T17:00:00.000Z");
  });

  it("returns the current values for each period", () => {
    const date = new Date("2026-11-27T05:00:00.000Z");
    expect(periodValueForDate("weekly", date)).toBe("2026-11-23");
    expect(periodValueForDate("monthly", date)).toBe("2026-11");
    expect(periodValueForDate("semester", date)).toBe("2026/2027-S1");
    expect(periodValueForDate("yearly", date)).toBe("2026/2027");
  });
});

describe("dashboard calculations", () => {
  it("keeps the documented targets and divisors", () => {
    expect(YEARLY_TARGET_HOURS.CAREER / PERIOD_DIVISORS.weekly).toBeCloseTo(
      200 / 52,
    );
    expect(
      YEARLY_TARGET_HOURS.PHYSICAL_HEALTH / PERIOD_DIVISORS.semester,
    ).toBe(12.5);
  });

  it("assigns freshness status at the 7 and 14 day boundaries", () => {
    const now = new Date("2026-11-27T05:00:00.000Z");
    expect(dashboardStatus(null, now)).toBe("none");
    expect(dashboardStatus(new Date("2026-11-21T05:00:00.000Z"), now)).toBe(
      "green",
    );
    expect(dashboardStatus(new Date("2026-11-20T05:00:00.000Z"), now)).toBe(
      "yellow",
    );
    expect(dashboardStatus(new Date("2026-11-13T05:00:00.000Z"), now)).toBe(
      "red",
    );
  });
});
