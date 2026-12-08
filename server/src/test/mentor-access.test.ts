import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  clearCentralMentorCache,
  isCentralMentorOf,
  listCentralMentees,
} from "../lib/central-access";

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

describe("Central mentor access", () => {
  let calls: URL[];

  beforeEach(() => {
    process.env.CENTRAL_API_BASE_URL = "http://central.test";
    process.env.CENTRAL_API_TOKEN = "token";
    process.env.CENTRAL_APPLICATION_ID = "idp";
    clearCentralMentorCache();
    calls = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      calls.push(url);
      const mentor = url.searchParams.get("mentor_person_id");
      const rows = mentor === "mentor-1" ? [assignment("mentee-1", "mentor-1")] : [];
      return Response.json({ data: { application_id: "idp", assignments: rows } });
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    process.env = { ...env };
  });

  it("asks Central for the mentor's mentees in the idp application", async () => {
    const mentees = await listCentralMentees("mentor-1");
    expect(mentees.map((row) => row.mentee.person_id)).toEqual(["mentee-1"]);
    expect(calls[0]?.pathname).toBe("/api/internal/application-entitlements/mentor-assignments");
    expect(calls[0]?.searchParams.get("application_id")).toBe("idp");
  });

  it("grants access only to the mentor's own mentees", async () => {
    expect(await isCentralMentorOf("mentor-1", "mentee-1")).toBe(true);
    expect(await isCentralMentorOf("mentor-1", "someone-else")).toBe(false);
    expect(await isCentralMentorOf("other", "mentee-1")).toBe(false);
    expect(await isCentralMentorOf("mentee-1", "mentee-1")).toBe(false);
  });

  it("grants nothing extra when Central is unavailable", async () => {
    globalThis.fetch = (async () => new Response("down", { status: 503 })) as unknown as typeof fetch;
    expect(await isCentralMentorOf("mentor-1", "mentee-1")).toBe(false);
    await expect(listCentralMentees("mentor-1")).rejects.toThrow();
  });

  it("caches the mentee list", async () => {
    await listCentralMentees("mentor-1");
    await listCentralMentees("mentor-1");
    expect(calls).toHaveLength(1);
  });
});
