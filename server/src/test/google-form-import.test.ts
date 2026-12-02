import { describe, expect, it } from "bun:test";
import {
  googleDriveFileId,
  parseCsv,
  parseGoogleFormTimestamp,
  sourceKey,
} from "../scripts/import-google-form";

describe("Google Form import helpers", () => {
  it("parses quoted commas, escaped quotes, and multiline cells", () => {
    expect(
      parseCsv('a,b\n"one, two","line 1\nline 2"\n"say ""hi""",done\n'),
    ).toEqual([
      ["a", "b"],
      ["one, two", "line 1\nline 2"],
      ['say "hi"', "done"],
    ]);
  });

  it("parses Google Form timestamps as Asia/Jakarta time", () => {
    expect(
      parseGoogleFormTimestamp("7/13/2026 13:30:46")?.toISOString(),
    ).toBe("2026-07-13T06:30:46.000Z");
    expect(parseGoogleFormTimestamp("2/30/2026 13:30:46")).toBeNull();
  });

  it("extracts both common Google Drive link formats", () => {
    expect(
      googleDriveFileId("https://drive.google.com/open?id=file_123"),
    ).toBe("file_123");
    expect(
      googleDriveFileId("https://drive.google.com/file/d/file-456/view"),
    ).toBe("file-456");
    expect(googleDriveFileId("https://example.com/file/123")).toBeNull();
  });

  it("builds deterministic, row-specific import keys", () => {
    expect(sourceKey(["a", "b"])).toBe(sourceKey(["a", "b"]));
    expect(sourceKey(["a", "b"])).not.toBe(sourceKey(["a", "c"]));
  });
});
