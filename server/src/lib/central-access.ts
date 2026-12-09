import {
  CentralDataClient,
} from "mws-central-auth/data-client";
import {
  centralAccessCacheMs,
  centralApiBase,
  centralApiToken,
  centralApplicationId,
  centralOrganizationId,
  centralRequestTimeoutMs,
} from "./central-config";
import {
  hasExactRolePermissionSet,
  normalizeAppRole,
  normalizePermissions,
  type AppRole,
} from "./access-control";

export class CentralUnavailableError extends Error {
  constructor(message = "Central identity service is unavailable") {
    super(message);
    this.name = "CentralUnavailableError";
  }
}

type ApplicationEntitlement = {
  id: string;
  person_id: string;
  application_id: string;
  organization_id: string;
  role: string;
  permissions: string[];
  version: number;
  is_active: boolean;
  granted_at: string;
  updated_at: string;
};

type EmployeeProfile = {
  id: string;
  person_id: string;
  employee_id: string;
  full_name: string;
  nick_name: string;
  birth_date: string;
  email: string;
  gender: string;
  photo_url: string | null;
  unit: string;
  unit_id: string;
  job_position: string;
  job_level: string;
  is_teaching_role: boolean;
  status: string;
  employment_type: string;
};

type EmployeeListResult = {
  data: EmployeeProfile[];
  paging: {
    size: number;
    current_page: number;
    total_page: number;
    total_item: number;
  };
};

type CacheEntry = {
  entitlement: ApplicationEntitlement | null;
  expiresAt: number;
};

const entitlementCache = new Map<string, CacheEntry>();
let centralClient: CentralDataClient | null = null;

function client(): CentralDataClient {
  centralClient ??= new CentralDataClient({
    baseUrl: centralApiBase(),
    token: centralApiToken(),
    timeoutMs: centralRequestTimeoutMs(),
  });
  return centralClient;
}

function centralApiStatus(error: unknown): number {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return 0;
  }
  const status = (error as { status?: unknown }).status;
  return typeof status === "number" ? status : 0;
}

function cacheKey(personId: string): string {
  return `${centralOrganizationId()}:${centralApplicationId()}:${personId}`;
}

function isMatchingEntitlement(
  entitlement: ApplicationEntitlement,
  personId: string,
): boolean {
  return (
    entitlement.person_id === personId &&
    entitlement.application_id === centralApplicationId() &&
    entitlement.organization_id === centralOrganizationId() &&
    typeof entitlement.role === "string" &&
    entitlement.role.length > 0 &&
    Number.isInteger(entitlement.version) &&
    entitlement.version > 0 &&
    Array.isArray(entitlement.permissions) &&
    entitlement.permissions.every(
      (permission) =>
        typeof permission === "string" && permission.length > 0,
    )
  );
}

function hasSupportedAccess(entitlement: ApplicationEntitlement): boolean {
  const role = normalizeAppRole(entitlement.role);
  return (
    role !== null &&
    hasExactRolePermissionSet(role, normalizePermissions(entitlement.permissions))
  );
}

export function clearCentralEntitlementCache(): void {
  entitlementCache.clear();
}

export async function lookupCentralEntitlement(
  personId: string,
): Promise<ApplicationEntitlement | null> {
  const key = cacheKey(personId);
  const cached = entitlementCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.entitlement;

  let entitlement: ApplicationEntitlement | null;
  try {
    entitlement = await client().lookupApplicationEntitlement({
      person_id: personId,
      application_id: centralApplicationId(),
    });
  } catch (error) {
    const status = centralApiStatus(error);
    console.error(`[central-auth] Entitlement lookup failed (status ${status})`);
    throw new CentralUnavailableError();
  }

  if (entitlement && !isMatchingEntitlement(entitlement, personId)) {
    console.error("[central-auth] Central returned a mismatched entitlement");
    throw new CentralUnavailableError("Central entitlement is invalid");
  }

  const activeEntitlement =
    entitlement?.is_active && hasSupportedAccess(entitlement)
      ? entitlement
      : null;
  if (entitlement?.is_active && !activeEntitlement) {
    console.warn(
      "[central-auth] Entitlement has an unsupported role or incomplete permission set",
    );
  }
  entitlementCache.set(key, {
    entitlement: activeEntitlement,
    expiresAt: Date.now() + centralAccessCacheMs(),
  });

  return activeEntitlement;
}

export async function listCentralEmployees(input: {
  page: number;
  size: number;
  q?: string;
  status?: string;
  unitId?: string;
}): Promise<EmployeeListResult> {
  try {
    return (await client().listEmployees({
      page: input.page,
      size: input.size,
      q: input.q,
      status: input.status,
      unit_id: input.unitId,
    })) as EmployeeListResult;
  } catch (error) {
    const status = centralApiStatus(error);
    console.error(`[central-auth] Employee list failed (status ${status})`);
    throw new CentralUnavailableError();
  }
}

export function staffDirectoryUnitId(
  employee: Pick<EmployeeProfile, "unit_id"> | null,
  allUnits: boolean,
): string | null | undefined {
  if (allUnits) return undefined;
  return employee?.unit_id.trim() || null;
}

export function canAccessAllStaffUnits(role: AppRole): boolean {
  return role === "DIRECTOR" || role === "SUPER_ADMIN";
}

function normalizedStaffLabel(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, " ");
}

export function canAccessAllAnalyticsUnits(
  role: AppRole,
  viewer: Pick<EmployeeProfile, "job_position" | "job_level"> | null,
): boolean {
  if (canAccessAllStaffUnits(role)) return true;
  const leadership = [viewer?.job_position ?? "", viewer?.job_level ?? ""].map(
    normalizedStaffLabel,
  );
  return leadership.some(
    (value) =>
      /(^| )(director|direktur|dgm)( |$)/.test(value) ||
      value.includes("deputy general manager") ||
      value.includes("head of care"),
  );
}

export function canAccessStaffActivity(
  viewer: Pick<
    EmployeeProfile,
    "unit" | "unit_id" | "job_position" | "job_level"
  > | null,
  targetUnitId: string,
  role?: AppRole,
): boolean {
  if (role && canAccessAllAnalyticsUnits(role, viewer)) return true;
  const viewerUnitId = viewer?.unit_id.trim();
  return Boolean(viewerUnitId && targetUnitId.trim() === viewerUnitId);
}

export function canOverrideIdpRequests(role: AppRole): boolean {
  return role === "SUPER_ADMIN";
}

// Approval by role only. Who approves a request:
// - the staff member's active mentor (checked separately, any role);
// - otherwise a Unit Admin (role ADMIN) of the requester's unit;
// - Super Admin can always override.
// Unit Admins must also confirm the requester has no active mentor.
export function canReviewIdpRequest(
  role: AppRole,
  viewer: Pick<EmployeeProfile, "unit_id"> | null,
  requesterUnitId: string,
): boolean {
  if (canOverrideIdpRequests(role)) return true;
  if (role !== "ADMIN") return false;
  const viewerUnitId = viewer?.unit_id.trim();
  return Boolean(viewerUnitId && viewerUnitId === requesterUnitId.trim());
}

export type MentorAssignment = {
  id: string;
  mentee: { person_id: string; full_name: string; email: string; employee_id: string | null; unit: { id: string; name: string } | null };
  mentor: { person_id: string; full_name: string; email: string; employee_id: string | null; unit: { id: string; name: string } | null };
  started_at: string;
};

const menteeCache = new Map<string, { assignments: MentorAssignment[]; expiresAt: number }>();

let mentoredCache: { personIds: Set<string>; expiresAt: number; applicationId: string } | null = null;

export function clearCentralMentorCache(): void {
  menteeCache.clear();
  mentoredCache = null;
}

async function fetchMentorAssignments(
  filter: { mentor_person_id?: string; mentee_person_id?: string },
): Promise<MentorAssignment[]> {
  const url = new URL("/api/internal/application-entitlements/mentor-assignments", centralApiBase());
  url.searchParams.set("application_id", centralApplicationId());
  for (const [key, value] of Object.entries(filter)) {
    if (value) url.searchParams.set(key, value);
  }
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json", Authorization: `Bearer ${centralApiToken()}` },
      signal: AbortSignal.timeout(centralRequestTimeoutMs()),
    });
  } catch {
    console.error("[central-auth] Mentor lookup failed (status 0)");
    throw new CentralUnavailableError();
  }
  if (!response.ok) {
    console.error(`[central-auth] Mentor lookup failed (status ${response.status})`);
    throw new CentralUnavailableError();
  }
  const payload = (await response.json().catch(() => null)) as {
    data?: { assignments?: MentorAssignment[] };
  } | null;
  return Array.isArray(payload?.data?.assignments) ? payload.data.assignments : [];
}

// Active mentees of one mentor, as decided by CARE in Central.
export async function listCentralMentees(mentorPersonId: string): Promise<MentorAssignment[]> {
  const key = `${centralApplicationId()}:${mentorPersonId}`;
  const cached = menteeCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.assignments;
  const assignments = (await fetchMentorAssignments({ mentor_person_id: mentorPersonId }))
    .filter((row) => row.mentor.person_id === mentorPersonId);
  menteeCache.set(key, { assignments, expiresAt: Date.now() + centralAccessCacheMs() });
  return assignments;
}

// For places where mentoring only adds access on top of a role. If Central's
// mentor endpoint fails, the role's normal access keeps working and nothing extra is granted.
export async function listCentralMenteesOrEmpty(mentorPersonId: string): Promise<MentorAssignment[]> {
  try {
    return await listCentralMentees(mentorPersonId);
  } catch {
    return [];
  }
}

// Everyone who currently has an effective mentor. Throws when Central is
// unavailable so callers can fail closed.
export async function listCentralMentoredPersonIds(): Promise<Set<string>> {
  const applicationId = centralApplicationId();
  if (
    mentoredCache &&
    mentoredCache.applicationId === applicationId &&
    mentoredCache.expiresAt > Date.now()
  ) {
    return mentoredCache.personIds;
  }
  const personIds = new Set(
    (await fetchMentorAssignments({})).map((row) => row.mentee.person_id),
  );
  mentoredCache = { personIds, applicationId, expiresAt: Date.now() + centralAccessCacheMs() };
  return personIds;
}

export async function lookupCentralMentor(menteePersonId: string): Promise<MentorAssignment | null> {
  const rows = await fetchMentorAssignments({ mentee_person_id: menteePersonId });
  return rows.find((row) => row.mentee.person_id === menteePersonId) ?? null;
}

export async function isCentralMentorOf(mentorPersonId: string, menteePersonId: string): Promise<boolean> {
  if (!mentorPersonId || mentorPersonId === menteePersonId) return false;
  const mentees = await listCentralMenteesOrEmpty(mentorPersonId);
  return mentees.some((row) => row.mentee.person_id === menteePersonId);
}

export async function lookupCentralEmployee(
  personId: string,
): Promise<EmployeeProfile | null> {
  try {
    return (await client().lookupEmployee({
      person_id: personId,
    })) as EmployeeProfile;
  } catch (error) {
    const status = centralApiStatus(error);
    if (status === 404) return null;
    console.error(`[central-auth] Employee lookup failed (status ${status})`);
    throw new CentralUnavailableError();
  }
}

function cookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    return part.slice(separator + 1).trim() || null;
  }
  return null;
}

export async function lookupCentralMeAvatar(
  cookieHeader: string | null,
): Promise<string | null> {
  const accessToken = cookieValue(cookieHeader, "access_token");
  if (!accessToken) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), centralRequestTimeoutMs());
  try {
    const response = await fetch(new URL("/api/auth/me", centralApiBase()), {
      headers: {
        Accept: "application/json",
        Cookie: `access_token=${accessToken}`,
      },
      signal: controller.signal,
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      data?: { avatar_url?: unknown };
    };
    const avatarUrl = payload.data?.avatar_url;
    return typeof avatarUrl === "string" && avatarUrl.trim()
      ? avatarUrl.trim()
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
