import type { AuthIdentity } from "../lib/auth";
import {
  DASHBOARD_PERIODS,
  PERIOD_DIVISORS,
  YEARLY_TARGET_HOURS,
  dashboardStatus,
  periodDateRange,
  periodLabel,
  periodValueForDate,
  type DashboardPeriod,
} from "../lib/dashboard";
import { toCategorySlug } from "../lib/idp-contract";
import { prisma } from "../lib/prisma";
import {
  IdpCategory,
  type IdpAuditAction,
} from "../generated/prisma/enums";
import { expirePendingIdpRequests } from "./idp-request-expiry";
import {
  findIdempotentResponse,
  isUniqueConstraintError,
  mutationReceiptData,
} from "../lib/idempotency";
import { academicYearForDate, listCentralAcademicYears } from "../lib/academic-years";

type IdpInput = {
  category: IdpCategory;
  activity: string;
  durationMinutes: number;
};


type ListInput = {
  page: number;
  pageSize: number;
  category?: IdpCategory;
};

const entryInclude = {
  documents: { orderBy: { uploadedAt: "asc" as const } },
  changeRequests: {
    orderBy: { createdAt: "desc" as const },
    take: 1,
  },
} as const;

function ownerWhere(identity: AuthIdentity) {
  return {
    centralOrganizationId: identity.organizationId,
    centralPersonId: identity.personId,
  };
}

function serializeEntry<T extends {
  id: string;
  category: IdpCategory;
  createdAt: Date;
  updatedAt: Date;
  documents?: Array<{
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    uploadedAt: Date;
  }>;
  changeRequests?: Array<{
    id: string;
    type: "EDIT" | "DELETE";
    status: "PENDING" | "APPROVED" | "REJECTED";
    reviewNote: string | null;
    reviewedAt: Date | null;
    expiresAt: Date;
    createdAt: Date;
  }>;
}>(
  entry: T,
  options: {
    documentDownloadUrl?: (entryId: string, documentId: string) => string;
  } = {},
) {
  const latestRequest = entry.changeRequests?.[0];
  const {
    changeRequests: _changeRequests,
    documents: _documents,
    ...entryFields
  } = entry;
  return {
    ...entryFields,
    category: toCategorySlug(entry.category),
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
    documents: (entry.documents ?? []).map((document) => ({
      id: document.id,
      originalName: document.originalName,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      uploadedAt: document.uploadedAt.toISOString(),
      downloadUrl: options.documentDownloadUrl?.(entry.id, document.id) ??
        `/api/idp/${entry.id}/documents/${document.id}/download`,
    })),
    latestRequest: latestRequest
      ? {
          id: latestRequest.id,
          type: latestRequest.type.toLowerCase(),
          status: latestRequest.status.toLowerCase(),
          reviewNote: latestRequest.reviewNote,
          reviewedAt: latestRequest.reviewedAt?.toISOString() ?? null,
          expiresAt: latestRequest.expiresAt.toISOString(),
          createdAt: latestRequest.createdAt.toISOString(),
        }
      : null,
  };
}

export async function listOwnIdpEntries(
  identity: AuthIdentity,
  input: ListInput,
) {
  await expirePendingIdpRequests();
  const where = {
    ...ownerWhere(identity),
    ...(input.category ? { category: input.category } : {}),
  };
  const skip = (input.page - 1) * input.pageSize;
  const [entries, total] = await prisma.$transaction([
    prisma.idpEntry.findMany({
      where,
      include: entryInclude,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: input.pageSize,
    }),
    prisma.idpEntry.count({ where }),
  ]);

  return paginatedEntries(entries.map((entry) => serializeEntry(entry)), total, input);
}

export async function listEntriesForPerson(
  identity: AuthIdentity,
  personId: string,
  input: ListInput,
) {
  const where = {
    centralOrganizationId: identity.organizationId,
    centralPersonId: personId,
    ...(input.category ? { category: input.category } : {}),
  };
  const skip = (input.page - 1) * input.pageSize;
  const [entries, total] = await prisma.$transaction([
    prisma.idpEntry.findMany({
      where,
      include: { documents: { orderBy: { uploadedAt: "asc" } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: input.pageSize,
    }),
    prisma.idpEntry.count({ where }),
  ]);

  return paginatedEntries(
    entries.map((entry) =>
      serializeEntry(entry, {
        documentDownloadUrl: (entryId, documentId) =>
          `/api/admin/staff/${encodeURIComponent(personId)}/activities/${entryId}/documents/${documentId}/download`,
      })
    ),
    total,
    input,
  );
}

function paginatedEntries<T>(data: T[], total: number, input: ListInput) {
  return {
    data,
    paging: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    },
  };
}

export async function getOwnIdpEntry(identity: AuthIdentity, id: string) {
  await expirePendingIdpRequests();
  const entry = await prisma.idpEntry.findFirst({
    where: { id, ...ownerWhere(identity) },
    include: entryInclude,
  });
  return entry ? serializeEntry(entry) : null;
}

export async function createOwnIdpEntry(
  identity: AuthIdentity,
  input: IdpInput,
  idempotencyKey: string,
) {
  const operation = "CREATE_IDP";
  const cached = await findIdempotentResponse<ReturnType<typeof serializeEntry>>(
    identity,
    idempotencyKey,
    operation,
  );
  if (cached) return cached;
  try {
    return await prisma.$transaction(async (transaction) => {
      const academicYear = await academicYearForDate(new Date());
      const created = await transaction.idpEntry.create({
        data: { ...ownerWhere(identity), ...input, ...academicYear },
        include: entryInclude,
      });
      await transaction.idpAuditLog.create({
        data: {
          centralOrganizationId: identity.organizationId,
          actorPersonId: identity.personId,
          subjectPersonId: identity.personId,
          idpEntryId: created.id,
          action: "CREATE",
          category: created.category,
          durationMinutes: created.durationMinutes,
          metadata: {
            ...auditIdentityMetadata(identity),
            activity: created.activity,
          },
        },
      });
      const response = serializeEntry(created);
      await transaction.idpMutationReceipt.create({
        data: mutationReceiptData(
          identity,
          idempotencyKey,
          operation,
          response,
        ),
      });
      return response;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findIdempotentResponse<ReturnType<typeof serializeEntry>>(
        identity,
        idempotencyKey,
        operation,
      );
      if (replay) return replay;
    }
    throw error;
  }
}

const dashboardCategories = [
  IdpCategory.CAREER,
  IdpCategory.PHYSICAL_HEALTH,
  IdpCategory.SPIRITUALITY,
  IdpCategory.MENTAL_HEALTH,
  IdpCategory.COMMUNITY_INVOLVEMENT,
] as const;

function rounded(value: number): number {
  return Number(value.toFixed(2));
}

export async function getOwnDashboard(
  identity: AuthIdentity,
  input: { period: DashboardPeriod; value?: string } = { period: "yearly" },
) {
  const academicYears =
    input.period === "yearly" || input.period === "semester"
      ? await listCentralAcademicYears()
      : [];
  const selectedPeriod = periodDateRange(
    input.period,
    input.value,
    academicYears,
  );
  const rows = await prisma.idpEntry.groupBy({
    by: ["category"],
    where: {
      ...ownerWhere(identity),
      createdAt: { gte: selectedPeriod.start, lt: selectedPeriod.end },
    },
    _count: { _all: true },
    _sum: { durationMinutes: true },
    _max: { createdAt: true },
  });
  const byCategory = new Map(rows.map((row) => [row.category, row]));
  const summary = Object.fromEntries(
    dashboardCategories.map((category) => {
      const row = byCategory.get(category);
      const achieved = rounded((row?._sum.durationMinutes ?? 0) / 60);
      const target = rounded(
        YEARLY_TARGET_HOURS[category] / PERIOD_DIVISORS[input.period],
      );
      const lastUpdate = row?._max.createdAt ?? null;
      return [
        toCategorySlug(category),
        {
          achieved,
          target,
          rate: rounded(target > 0 ? (achieved / target) * 100 : 0),
          submissions: row?._count._all ?? 0,
          lastUpdate: lastUpdate?.toISOString() ?? null,
          status: dashboardStatus(lastUpdate),
        },
      ];
    }),
  );

  return {
    summary,
    isAggregate: false,
    period: {
      type: input.period,
      value: selectedPeriod.value,
      label: periodLabel(input.period, selectedPeriod.value, academicYears),
      start: selectedPeriod.start.toISOString(),
      end: selectedPeriod.end.toISOString(),
    },
  };
}

export async function getOwnDashboardPeriods(identity: AuthIdentity) {
  const [rows, academicYears] = await Promise.all([
    prisma.idpEntry.findMany({
      where: ownerWhere(identity),
      select: { createdAt: true },
      distinct: ["createdAt"],
    }),
    listCentralAcademicYears(),
  ]);
  const now = new Date();
  const current = Object.fromEntries(
    DASHBOARD_PERIODS.map((period) => [
      period,
      periodValueForDate(period, now, academicYears),
    ]),
  ) as Record<DashboardPeriod, string>;
  const sortedAcademicYears = [...academicYears].sort(
    (left, right) => right.startDate.localeCompare(left.startDate),
  );
  const activeAcademicYear = sortedAcademicYears.find((year) => {
    const start = new Date(`${year.startDate}T00:00:00+07:00`);
    const end = year.endDate
      ? new Date(`${year.endDate}T23:59:59+07:00`)
      : null;
    return start <= now && (!end || now <= end);
  }) ?? sortedAcademicYears[0];
  if (activeAcademicYear) {
    current.yearly = activeAcademicYear.academicYear;
    current.semester = periodValueForDate("semester", now, academicYears);
  }
  const options = Object.fromEntries(
    DASHBOARD_PERIODS.map((period) => {
      const values = new Set([
        current[period],
        ...(period === "yearly"
          ? academicYears.map((year) => year.academicYear)
          : period === "semester"
            ? academicYears.flatMap((year) =>
                year.semesters.map((semester) => `${year.academicYear}-S${semester.position}`),
              )
            : []),
        ...rows.map((row) =>
          periodValueForDate(period, row.createdAt, academicYears),
        ),
      ]);
      return [
        period,
        [...values]
          .sort(
            (left, right) =>
              periodDateRange(period, right, academicYears).start.getTime() -
              periodDateRange(period, left, academicYears).start.getTime(),
          )
          .map((value) => ({
            value,
            label: periodLabel(period, value, academicYears),
            ...(period === "yearly" || period === "semester"
              ? {
                  status: academicYears
                    .find((year) => value.startsWith(year.academicYear))
                    ?.status?.toLowerCase(),
                }
              : {}),
          })),
      ];
    }),
  );
  return { current, options };
}

export async function getActivitySummaryByPersonIds(
  organizationId: string,
  personIds: string[],
) {
  if (personIds.length === 0) return new Map();
  const rows = await prisma.idpEntry.groupBy({
    by: ["centralPersonId"],
    where: {
      centralOrganizationId: organizationId,
      centralPersonId: { in: personIds },
    },
    _count: { _all: true },
    _sum: { durationMinutes: true },
    _max: { updatedAt: true },
  });
  return new Map(
    rows.map((row) => [
      row.centralPersonId,
      {
        entryCount: row._count._all,
        durationMinutes: row._sum.durationMinutes ?? 0,
        lastUpdatedAt: row._max.updatedAt?.toISOString() ?? null,
      },
    ]),
  );
}

export async function listAuditLogs(
  identity: AuthIdentity,
  input: {
    page: number;
    pageSize: number;
    personId?: string;
    action?: IdpAuditAction;
  },
) {
  const where = {
    centralOrganizationId: identity.organizationId,
    ...(input.personId ? { subjectPersonId: input.personId } : {}),
    ...(input.action ? { action: input.action } : {}),
  };
  const [logs, total] = await prisma.$transaction([
    prisma.idpAuditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    prisma.idpAuditLog.count({ where }),
  ]);
  return {
    data: logs.map(({ eventKey: _eventKey, ...log }) => ({
      ...log,
      category: log.category ? toCategorySlug(log.category) : null,
      createdAt: log.createdAt.toISOString(),
    })),
    paging: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    },
  };
}

function auditIdentityMetadata(identity: AuthIdentity) {
  return {
    actorEmail: identity.email,
    subjectEmail: identity.email,
    actorRole: identity.role,
  };
}

export async function recordLoginAudit(
  identity: AuthIdentity,
  person?: { name?: string; unit?: string },
) {
  const eventKey = `LOGIN:${identity.organizationId}:${identity.sessionId}`;
  await prisma.idpAuditLog.upsert({
    where: { eventKey },
    update: {},
    create: {
      centralOrganizationId: identity.organizationId,
      actorPersonId: identity.personId,
      subjectPersonId: identity.personId,
      action: "LOGIN",
      eventKey,
      metadata: {
        ...auditIdentityMetadata(identity),
        actorName: person?.name ?? null,
        subjectName: person?.name ?? null,
        subjectUnit: person?.unit ?? null,
        source: identity.source,
      },
    },
  });
}

export async function recordStaffActivitiesViewAudit(
  identity: AuthIdentity,
  subject: { personId: string; email?: string; name?: string; unit?: string },
) {
  await prisma.idpAuditLog.create({
    data: {
      centralOrganizationId: identity.organizationId,
      actorPersonId: identity.personId,
      subjectPersonId: subject.personId,
      action: "VIEW_STAFF_ACTIVITIES",
      metadata: {
        actorEmail: identity.email,
        actorRole: identity.role,
        subjectEmail: subject.email ?? null,
        subjectName: subject.name ?? null,
        subjectUnit: subject.unit ?? null,
      },
    },
  });
}
