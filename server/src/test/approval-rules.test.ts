import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { clearCentralMentorCache } from "../lib/central-access";
import { canApproveRequest } from "../services/idp-change-request-service";

const originalFetch = globalThis.fetch;
const env = { ...process.env };

function assignment(menteeId: string, mentorId: string) {
  return {
    id: `assignment-${menteeId}`,
    mentee: { person_id: menteeId, full_name: menteeId, email: `${menteeId}@x.id`, employee_id: null, unit: null },
    mentor: { person_id: mentorId, full_name: mentorId, email: `${mentorId}@x.id`, employee_id: null, unit: null },
    started_at: "2026-12-01T00:00:00.000Z",
  };
}

// director-1 mentors staff-a; staff-b has no mentor. Both are in unit-1.
const rows = [assignment("staff-a", "director-1")];
const unit = { unit_id: "unit-1" };
const staffA = { requesterPersonId: "staff-a", requesterUnitId: "unit-1" };
const staffB = { requesterPersonId: "staff-b", requesterUnitId: "unit-1" };

describe("IDP request approval rules", () => {
  beforeEach(() => {
    process.env.CENTRAL_API_BASE_URL = "http://central.test";
    process.env.CENTRAL_API_TOKEN = "token";
    process.env.CENTRAL_APPLICATION_ID = "idp";
    clearCentralMentorCache();
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      const mentor = url.searchParams.get("mentor_person_id");
      const data = mentor ? rows.filter((row) => row.mentor.person_id === mentor) : rows;
      return Response.json({ data: { application_id: "idp", assignments: data } });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...env };
  });

  it("lets a mentor of any role approve only their own mentored staff", async () => {
    const director = { personId: "director-1", role: "DIRECTOR" as const };
    expect(await canApproveRequest(director, { unit_id: "other" }, staffA)).toBe(true);
    expect(await canApproveRequest(director, unit, staffB)).toBe(false);
  });

  it("lets a Unit Admin approve only staff without a mentor", async () => {
    const admin = { personId: "admin-1", role: "ADMIN" as const };
    expect(await canApproveRequest(admin, unit, staffB)).toBe(true);
    expect(await canApproveRequest(admin, unit, staffA)).toBe(false);
    expect(await canApproveRequest(admin, { unit_id: "unit-2" }, staffB)).toBe(false);
  });

  it("lets Super Admin override but never approve their own request", async () => {
    const superAdmin = { personId: "super-1", role: "SUPER_ADMIN" as const };
    expect(await canApproveRequest(superAdmin, null, staffA)).toBe(true);
    expect(await canApproveRequest(superAdmin, null, { requesterPersonId: "super-1", requesterUnitId: "unit-1" })).toBe(false);
  });

  it("denies plain users and Directors who are not the mentor", async () => {
    expect(await canApproveRequest({ personId: "user-1", role: "USER" }, unit, staffB)).toBe(false);
    expect(await canApproveRequest({ personId: "director-2", role: "DIRECTOR" }, unit, staffB)).toBe(false);
  });

  it("blocks Unit Admins when Central cannot say who has a mentor", async () => {
    globalThis.fetch = (async () => new Response("down", { status: 503 })) as unknown as typeof fetch;
    expect(await canApproveRequest({ personId: "admin-1", role: "ADMIN" }, unit, staffB)).toBe(false);
    expect(await canApproveRequest({ personId: "super-1", role: "SUPER_ADMIN" }, null, staffB)).toBe(true);
  });
});
