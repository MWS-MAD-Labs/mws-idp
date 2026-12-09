import { describe, expect, it } from "bun:test";
import { buildAdminAnalyticsSnapshot } from "../services/admin-analytics-service";
import { buildPdf, rankStaff, rankUnits } from "../services/analytics-export-service";

const start = new Date("2026-07-01T00:00:00+07:00");
const end = new Date("2027-07-01T00:00:00+07:00");
const employees = Array.from({ length: 14 }, (_, index) => ({
  person_id: `p-${index}`,
  email: `p${index}@x.id`,
  full_name: `Staff ${String(index).padStart(2, "0")}`,
  unit: index % 2 ? "Primary" : "Secondary",
  unit_id: index % 2 ? "u-primary" : "u-secondary",
}));
// Staff 13 has the most hours; Primary (odd indexes) has more total hours.
const entries = employees.flatMap((employee, index) =>
  Array.from({ length: index + 1 }, () => ({
    centralPersonId: employee.person_id,
    category: "CAREER" as const,
    durationMinutes: 60,
    createdAt: new Date("2026-09-10T03:00:00Z"),
  })),
);
const snapshot = buildAdminAnalyticsSnapshot(employees, entries, { start, end });

describe("analytics export", () => {
  it("ranks staff and units by hours, most first", () => {
    const staff = rankStaff(snapshot.staff);
    expect(staff[0]?.name).toBe("Staff 13");
    expect(staff.at(-1)?.name).toBe("Staff 00");
    expect(rankUnits(snapshot.staff).map((unit) => unit.unit)).toEqual(["Primary", "Secondary"]);
  });

  it("renders a PDF with top units and top staff", async () => {
    const pdf = await buildPdf(
      { ...snapshot, period: { type: "yearly", value: "2026", label: "2026/2027", start: start.toISOString(), end: end.toISOString() } },
      { title: "Staff Analytics Report", scopeLabel: "All units", generatedBy: "Tester", showUnits: true, topStaff: 10 },
    );
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
