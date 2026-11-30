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
import { IdpCategory } from "../generated/prisma/enums";
import { deleteDocumentObject } from "../lib/document-storage";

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
}>(entry: T, documentsHidden = false) {
  return {
    ...entry,
    category: toCategorySlug(entry.category),
    createdAt: entry.createdAt.toISOString(),
    updatedAt: entry.updatedAt.toISOString(),
    documents: (entry.documents ?? []).map((document) => ({
      id: document.id,
      originalName: document.originalName,
      mimeType: document.mimeType,
      sizeBytes: document.sizeBytes,
      uploadedAt: document.uploadedAt.toISOString(),
      downloadUrl: `/api/idp/${entry.id}/documents/${document.id}/download`,
    })),
    ...(documentsHidden ? { documentsHidden: true } : {}),
  };
}

export async function listOwnIdpEntries(
  identity: AuthIdentity,
  input: ListInput,
) {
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
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip,
      take: input.pageSize,
    }),
    prisma.idpEntry.count({ where }),
  ]);

  return paginatedEntries(
    entries.map((entry) => serializeEntry(entry, true)),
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
  const entry = await prisma.idpEntry.findFirst({
    where: { id, ...ownerWhere(identity) },
    include: entryInclude,
  });
  return entry ? serializeEntry(entry) : null;
}

export async function createOwnIdpEntry(
  identity: AuthIdentity,
  input: IdpInput,
) {
  const entry = await prisma.$transaction(async (transaction) => {
    const created = await transaction.idpEntry.create({
      data: { ...ownerWhere(identity), ...input },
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
        metadata: auditIdentityMetadata(identity),
      },
    });
    return created;
  });
  return serializeEntry(entry);
}

export async function updateOwnIdpEntry(
  identity: AuthIdentity,
  id: string,
  input: Partial<IdpInput>,
) {
  const entry = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.idpEntry.findFirst({
      where: { id, ...ownerWhere(identity) },
      select: { id: true },
    });
    if (!existing) return null;

    const updated = await transaction.idpEntry.update({
      where: { id: existing.id },
      data: input,
      include: entryInclude,
    });
    await transaction.idpAuditLog.create({
      data: {
        centralOrganizationId: identity.organizationId,
        actorPersonId: identity.personId,
        subjectPersonId: identity.personId,
        idpEntryId: updated.id,
        action: "UPDATE",
        category: updated.category,
        durationMinutes: updated.durationMinutes,
        metadata: auditIdentityMetadata(identity),
      },
    });
    return updated;
  });
  return entry ? serializeEntry(entry) : null;
}

export async function deleteOwnIdpEntry(identity: AuthIdentity, id: string) {
  const result = await prisma.$transaction(async (transaction) => {
    const existing = await transaction.idpEntry.findFirst({
      where: { id, ...ownerWhere(identity) },
      select: {
        id: true,
        category: true,
        durationMinutes: true,
        documents: { select: { storageKey: true } },
      },
    });
    if (!existing) return null;

    await transaction.idpEntry.delete({ where: { id: existing.id } });
    await transaction.idpAuditLog.create({
      data: {
        centralOrganizationId: identity.organizationId,
        actorPersonId: identity.personId,
        subjectPersonId: identity.personId,
        idpEntryId: existing.id,
        action: "DELETE",
        category: existing.category,
        durationMinutes: existing.durationMinutes,
        metadata: auditIdentityMetadata(identity),
      },
    });
    return existing.documents.map((document) => document.storageKey);
  });
  if (!result) return false;
  const removed = await Promise.allSettled(result.map(deleteDocumentObject));
  if (removed.some((item) => item.status === "rejected")) {
    console.warn("[storage] Some deleted IDP documents could not be removed");
  }
  return true;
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
  const selectedPeriod = periodDateRange(input.period, input.value);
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
      label: periodLabel(input.period, selectedPeriod.value),
      start: selectedPeriod.start.toISOString(),
      end: selectedPeriod.end.toISOString(),
    },
  };
}

export async function getOwnDashboardPeriods(identity: AuthIdentity) {
  const rows = await prisma.idpEntry.findMany({
    where: ownerWhere(identity),
    select: { createdAt: true },
    distinct: ["createdAt"],
  });
  const now = new Date();
  const current = Object.fromEntries(
    DASHBOARD_PERIODS.map((period) => [period, periodValueForDate(period, now)]),
  ) as Record<DashboardPeriod, string>;
  const options = Object.fromEntries(
    DASHBOARD_PERIODS.map((period) => {
      const values = new Set([
        current[period],
        ...rows.map((row) => periodValueForDate(period, row.createdAt)),
      ]);
      return [
        period,
        [...values]
          .sort(
            (left, right) =>
              periodDateRange(period, right).start.getTime() -
              periodDateRange(period, left).start.getTime(),
          )
          .map((value) => ({ value, label: periodLabel(period, value) })),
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
  input: { page: number; pageSize: number; personId?: string },
) {
  const where = {
    centralOrganizationId: identity.organizationId,
    ...(input.personId ? { subjectPersonId: input.personId } : {}),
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

export async function recordLoginAudit(identity: AuthIdentity) {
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
