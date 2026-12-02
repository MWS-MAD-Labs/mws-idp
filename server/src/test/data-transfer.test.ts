import { describe, expect, it } from "bun:test";
import { serializeIdpExportCsv } from "../services/data-transfer-service";

describe("data transfer export", () => {
  it("writes an Excel-compatible CSV with Jakarta timestamps and escaped fields", () => {
    const csv = serializeIdpExportCsv([
      {
        id: "entry-1",
        email: "employee@example.com",
        name: "Doe, Jane",
        unit: "Learning",
        category: "career",
        activity: 'Read "Deep Work"\nand discuss it',
        durationMinutes: 90,
        durationHours: 1.5,
        createdAt: new Date("2026-12-02T02:00:00.000Z"),
        updatedAt: new Date("2026-12-02T03:15:30.000Z"),
        documentCount: 1,
        documentNames: "reflection.pdf",
      },
    ]);

    expect(csv.startsWith("\uFEFFEntry ID,Employee Email")).toBe(true);
    expect(csv).toContain('"Doe, Jane"');
    expect(csv).toContain('"Read ""Deep Work""\nand discuss it"');
    expect(csv).toContain("2026-12-02 09:00:00");
    expect(csv).toContain("2026-12-02 10:15:30");
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("neutralizes spreadsheet formulas in user-controlled CSV cells", () => {
    const csv = serializeIdpExportCsv([
      {
        id: "entry-2",
        email: "employee@example.com",
        name: "Example Employee",
        unit: "Learning",
        category: "career",
        activity: "=HYPERLINK(\"https://example.com\")",
        durationMinutes: 30,
        durationHours: 0.5,
        createdAt: new Date("2026-12-02T02:00:00.000Z"),
        updatedAt: new Date("2026-12-02T02:00:00.000Z"),
        documentCount: 0,
        documentNames: "",
      },
    ]);

    expect(csv).toContain('"\'=HYPERLINK(""https://example.com"")"');
  });
});
