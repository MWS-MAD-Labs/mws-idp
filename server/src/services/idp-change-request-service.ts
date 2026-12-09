import type { AuthIdentity } from "../lib/auth";
import {
  canOverrideIdpRequests,
  canReviewIdpRequest,
  CentralUnavailableError,
  isCentralMentorOf,
  listCentralMenteesOrEmpty,
  listCentralMentoredPersonIds,
  lookupCentralEmployee,
} from "../lib/central-access";
import { deleteDocumentObject } from "../lib/document-storage";
import { prisma } from "../lib/prisma";
import type { IdpCategory } from "../generated/prisma/enums";
import { categoryValues, toCategorySlug } from "../lib/idp-contract";
import { expirePendingIdpRequests } from "./idp-request-expiry";
import {
  findIdempotentResponse,
  isUniqueConstraintError,
  mutationReceiptData,
} from "../lib/idempotency";

const REVIEW_WINDOW_MS = 3 * 24 * 60 * 60 * 1_000;

type ProposedEdit = {
  category: IdpCategory;
  activity: string;
  durationMinutes: number;
};

function auditEntrySnapshot(entry: {
  category: IdpCategory;
  activity: string;
  durationMinutes: number;
}) {
  return {
    category: toCategorySlug(entry.category),
    activity: entry.activity,
    durationMinutes: entry.durationMinutes,
  };
}

type SerializedEntrySnapshot = {
  category: (typeof categoryValues)[number];
  activity: string;
  durationMinutes: number;
};

function serializedEntrySnapshot(value: unknown): SerializedEntrySnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const snapshot = value as Record<string, unknown>;
  if (
    typeof snapshot.category !== "string" ||
    !categoryValues.includes(snapshot.category as (typeof categoryValues)[number]) ||
    typeof snapshot.activity !== "string" ||
    typeof snapshot.durationMinutes !== "number"
  ) {
    return null;
  }
  return {
    category: snapshot.category as (typeof categoryValues)[number],
    activity: snapshot.activity,
    durationMinutes: snapshot.durationMinutes,
  };
}

function auditRequestSnapshot(metadata: unknown) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const values = metadata as Record<string, unknown>;
  const requestId = typeof values.requestId === "string" ? values.requestId : null;
  const entry = serializedEntrySnapshot(values.before ?? values.record);
  return requestId && entry ? { requestId, entry } : null;
}

export class PendingChangeRequestError extends Error {
  constructor() {
    super("This IDP entry already has a pending change request");
    this.name = "PendingChangeRequestError";
  }
}

export class ReviewForbiddenError extends Error {
  constructor(
    message = "Only the staff member's mentor, or a Unit Admin when the staff member has no mentor, can review this request",
  ) {
    super(message);
    this.name = "ReviewForbiddenError";
  }
}

export class RequestNoLongerPendingError extends Error {
  constructor() {
    super("This request is no longer pending");
    this.name = "RequestNoLongerPendingError";
  }
}

function ownerWhere(identity: AuthIdentity) {
  return {
    centralOrganizationId: identity.organizationId,
    centralPersonId: identity.personId,
  };
}

function serializeRequest(request: {
  id: string;
  idpEntryId: string;
  requesterPersonId: string;
  requesterName: string;
  requesterEmail: string;
  requesterUnitId: string;
  type: "EDIT" | "DELETE";
  status: "PENDING" | "APPROVED" | "REJECTED";
  proposedCategory: IdpCategory | null;
  proposedActivity: string | null;
  proposedDurationMinutes: number | null;
  reviewedByPersonId: string | null;
  reviewNote: string | null;
  reviewedAt: Date | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  idpEntry?: {
    category: IdpCategory;
    activity: string;
    durationMinutes: number;
  };
}, originalEntry?: SerializedEntrySnapshot) {
  return {
    ...request,
    type: request.type.toLowerCase(),
    status: request.status.toLowerCase(),
    proposedCategory: request.proposedCategory
      ? toCategorySlug(request.proposedCategory)
      : null,
    createdAt: request.createdAt.toISOString(),
    updatedAt: request.updatedAt.toISOString(),
    expiresAt: request.expiresAt.toISOString(),
    reviewedAt: request.reviewedAt?.toISOString() ?? null,
    ...(request.idpEntry
      ? {
          idpEntry: {
            ...request.idpEntry,
            category: toCategorySlug(request.idpEntry.category),
          },
          originalEntry: originalEntry ?? {
            ...request.idpEntry,
            category: toCategorySlug(request.idpEntry.category),
          },
        }
      : {}),
  };
}

async function requester(identity: AuthIdentity) {
  const employee = await lookupCentralEmployee(identity.personId);
  const unitId = employee?.unit_id.trim();
  if (!unitId) {
    throw new ReviewForbiddenError(
      "Your unit is not available in Central, so this request cannot be routed for approval",
    );
  }
  return {
    requesterUnitId: unitId,
    requesterName: employee?.full_name.trim() || identity.email,
    requesterEmail: identity.email,
  };
}

export async function createEditRequest(
  identity: AuthIdentity,
  entryId: string,
  input: ProposedEdit,
  idempotencyKey: string,
) {
  const operation = "REQUEST_EDIT";
  const cached = await findIdempotentResponse<ReturnType<typeof serializeRequest>>(
    identity,
    idempotencyKey,
    operation,
  );
  if (cached) return cached;
  const requestOwner = await requester(identity);
  await expirePendingIdpRequests();
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const entry = await transaction.idpEntry.findFirst({
        where: { id: entryId, ...ownerWhere(identity) },
      });
      if (!entry) return null;
      const pending = await transaction.idpChangeRequest.findFirst({
        where: { idpEntryId: entry.id, status: "PENDING" },
        select: { id: true },
      });
      if (pending) throw new PendingChangeRequestError();
      const request = await transaction.idpChangeRequest.create({
        data: {
          idpEntryId: entry.id,
          centralOrganizationId: identity.organizationId,
          requesterPersonId: identity.personId,
          ...requestOwner,
          type: "EDIT",
          proposedCategory: input.category,
          proposedActivity: input.activity,
          proposedDurationMinutes: input.durationMinutes,
          expiresAt: new Date(Date.now() + REVIEW_WINDOW_MS),
        },
      });
      await transaction.idpAuditLog.create({
        data: {
          centralOrganizationId: identity.organizationId,
          actorPersonId: identity.personId,
          subjectPersonId: identity.personId,
          idpEntryId: entry.id,
          action: "REQUEST_EDIT",
          category: entry.category,
          durationMinutes: entry.durationMinutes,
          metadata: {
            requestId: request.id,
            actorEmail: identity.email,
            subjectEmail: identity.email,
            subjectName: requestOwner.requesterName,
            actorRole: identity.role,
            before: auditEntrySnapshot(entry),
            proposed: {
              category: toCategorySlug(input.category),
              activity: input.activity,
              durationMinutes: input.durationMinutes,
            },
          },
        },
      });
      const response = serializeRequest(request);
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
    return result;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findIdempotentResponse<ReturnType<typeof serializeRequest>>(
        identity,
        idempotencyKey,
        operation,
      );
      if (replay) return replay;
      throw new PendingChangeRequestError();
    }
    throw error;
  }
}

export async function createDeleteRequest(
  identity: AuthIdentity,
  entryId: string,
  idempotencyKey: string,
) {
  const operation = "REQUEST_DELETE";
  const cached = await findIdempotentResponse<ReturnType<typeof serializeRequest>>(
    identity,
    idempotencyKey,
    operation,
  );
  if (cached) return cached;
  const requestOwner = await requester(identity);
  await expirePendingIdpRequests();
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const entry = await transaction.idpEntry.findFirst({
        where: { id: entryId, ...ownerWhere(identity) },
      });
      if (!entry) return null;
      const pending = await transaction.idpChangeRequest.findFirst({
        where: { idpEntryId: entry.id, status: "PENDING" },
        select: { id: true },
      });
      if (pending) throw new PendingChangeRequestError();
      const request = await transaction.idpChangeRequest.create({
        data: {
          idpEntryId: entry.id,
          centralOrganizationId: identity.organizationId,
          requesterPersonId: identity.personId,
          ...requestOwner,
          type: "DELETE",
          expiresAt: new Date(Date.now() + REVIEW_WINDOW_MS),
        },
      });
      await transaction.idpAuditLog.create({
        data: {
          centralOrganizationId: identity.organizationId,
          actorPersonId: identity.personId,
          subjectPersonId: identity.personId,
          idpEntryId: entry.id,
          action: "REQUEST_DELETE",
          category: entry.category,
          durationMinutes: entry.durationMinutes,
          metadata: {
            requestId: request.id,
            actorEmail: identity.email,
            subjectEmail: identity.email,
            subjectName: requestOwner.requesterName,
            actorRole: identity.role,
            record: auditEntrySnapshot(entry),
          },
        },
      });
      const response = serializeRequest(request);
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
    return result;
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const replay = await findIdempotentResponse<ReturnType<typeof serializeRequest>>(
        identity,
        idempotencyKey,
        operation,
      );
      if (replay) return replay;
      throw new PendingChangeRequestError();
    }
    throw error;
  }
}

export async function listReviewRequests(
  identity: AuthIdentity,
  input: { page: number; pageSize: number; status: "pending" | "approved" | "rejected" },
) {
  await expirePendingIdpRequests();
  const [reviewer, mentees] = await Promise.all([
    lookupCentralEmployee(identity.personId),
    identity.source === "employee" ? listCentralMenteesOrEmpty(identity.personId) : Promise.resolve([]),
  ]);
  const unitId = reviewer?.unit_id.trim();
  const override = canOverrideIdpRequests(identity.role);
  const reviewsUnit = !override && canReviewIdpRequest(identity.role, reviewer, unitId ?? "");
  const menteeIds = mentees
    .map((row) => row.mentee.person_id)
    .filter((personId) => personId !== identity.personId);
  if (!override && !reviewsUnit && menteeIds.length === 0) {
    throw new ReviewForbiddenError();
  }
  // Unit Admins only handle staff without an active mentor. If Central cannot
  // tell us who has a mentor, the unit part stays empty (fail closed).
  let mentoredIds: string[] | null = null;
  if (reviewsUnit) {
    try {
      mentoredIds = [...(await listCentralMentoredPersonIds())];
    } catch {
      mentoredIds = null;
    }
  }
  const unitScope = reviewsUnit && mentoredIds
    ? [{
        requesterUnitId: unitId,
        ...(mentoredIds.length ? { requesterPersonId: { notIn: mentoredIds } } : {}),
      }]
    : [];
  const menteeScope = menteeIds.length ? [{ requesterPersonId: { in: menteeIds } }] : [];
  if (!override && unitScope.length === 0 && menteeScope.length === 0) {
    throw new CentralUnavailableError();
  }
  const scope = override ? {} : { OR: [...unitScope, ...menteeScope] };
  const where = {
    centralOrganizationId: identity.organizationId,
    status: input.status.toUpperCase() as "PENDING" | "APPROVED" | "REJECTED",
    ...scope,
  };
  const [requests, total] = await prisma.$transaction([
    prisma.idpChangeRequest.findMany({
      where,
      include: {
        idpEntry: {
          select: {
            category: true,
            activity: true,
            durationMinutes: true,
          },
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    prisma.idpChangeRequest.count({ where }),
  ]);
  const entryIds = [...new Set(requests.map((request) => request.idpEntryId))];
  const auditLogs = entryIds.length > 0
    ? await prisma.idpAuditLog.findMany({
        where: {
          centralOrganizationId: identity.organizationId,
          idpEntryId: { in: entryIds },
          action: { in: ["REQUEST_EDIT", "REQUEST_DELETE"] },
        },
        select: { metadata: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      })
    : [];
  const originalEntries = new Map<string, SerializedEntrySnapshot>();
  for (const auditLog of auditLogs) {
    const snapshot = auditRequestSnapshot(auditLog.metadata);
    if (snapshot && !originalEntries.has(snapshot.requestId)) {
      originalEntries.set(snapshot.requestId, snapshot.entry);
    }
  }
  return {
    data: requests.map((request) =>
      serializeRequest(request, originalEntries.get(request.id)),
    ),
    paging: {
      page: input.page,
      pageSize: input.pageSize,
      total,
      totalPages: Math.ceil(total / input.pageSize),
    },
  };
}

export async function canApproveRequest(
  identity: Pick<AuthIdentity, "personId" | "role">,
  reviewer: { unit_id: string } | null,
  request: { requesterPersonId: string; requesterUnitId: string },
): Promise<boolean> {
  if (request.requesterPersonId === identity.personId) return false;
  if (canOverrideIdpRequests(identity.role)) return true;
  if (await isCentralMentorOf(identity.personId, request.requesterPersonId)) return true;
  if (!canReviewIdpRequest(identity.role, reviewer, request.requesterUnitId)) return false;
  // Unit Admin: only when the requester has no active mentor. Fails closed if
  // Central cannot answer.
  try {
    return !(await listCentralMentoredPersonIds()).has(request.requesterPersonId);
  } catch {
    return false;
  }
}

export async function reviewChangeRequest(
  identity: AuthIdentity,
  requestId: string,
  input: { decision: "approved" | "rejected"; note?: string },
  idempotencyKey: string,
) {
  const operation = `REVIEW_${input.decision.toUpperCase()}`;
  const cached = await findIdempotentResponse<{
    id: string;
    status: "approved" | "rejected";
    reviewedAt: string;
  }>(identity, idempotencyKey, operation);
  if (cached) return cached;
  await expirePendingIdpRequests();
  const [reviewer, request] = await Promise.all([
    lookupCentralEmployee(identity.personId),
    prisma.idpChangeRequest.findFirst({
      where: { id: requestId, centralOrganizationId: identity.organizationId },
      include: { idpEntry: { include: { documents: true } } },
    }),
  ]);
  if (!request || request.status !== "PENDING") {
    const replay = await findIdempotentResponse<{
      id: string;
      status: "approved" | "rejected";
      reviewedAt: string;
    }>(identity, idempotencyKey, operation);
    if (replay) return replay;
    if (!request) return null;
    throw new RequestNoLongerPendingError();
  }
  if (request.requesterPersonId === identity.personId) {
    throw new ReviewForbiddenError("You cannot review your own change request");
  }
  if (!(await canApproveRequest(identity, reviewer, request))) {
    throw new ReviewForbiddenError();
  }

  const now = new Date();
  const approved = input.decision === "approved";
  try {
    const result = await prisma.$transaction(async (transaction) => {
      const claimed = await transaction.idpChangeRequest.updateMany({
        where: {
          id: request.id,
          status: "PENDING",
          expiresAt: { gt: now },
        },
        data: {
          status: approved ? "APPROVED" : "REJECTED",
          reviewedByPersonId: identity.personId,
          reviewedAt: now,
          reviewNote: input.note,
        },
      });
      if (claimed.count !== 1) throw new RequestNoLongerPendingError();

      if (approved && request.type === "EDIT") {
      if (
        !request.proposedCategory ||
        !request.proposedActivity ||
        !request.proposedDurationMinutes
      ) {
        throw new Error("Edit request is missing its proposed values");
      }
      await transaction.idpEntry.update({
        where: { id: request.idpEntryId },
        data: {
          category: request.proposedCategory,
          activity: request.proposedActivity,
          durationMinutes: request.proposedDurationMinutes,
        },
      });
      }

      await transaction.idpAuditLog.create({
        data: {
          centralOrganizationId: identity.organizationId,
          actorPersonId: identity.personId,
          subjectPersonId: request.requesterPersonId,
          idpEntryId: request.idpEntryId,
          action: approved
            ? request.type === "EDIT" ? "APPROVE_EDIT" : "APPROVE_DELETE"
            : request.type === "EDIT" ? "REJECT_EDIT" : "REJECT_DELETE",
          category: request.idpEntry.category,
          durationMinutes: request.idpEntry.durationMinutes,
          metadata: {
            requestId: request.id,
            actorEmail: identity.email,
            actorRole: identity.role,
            reviewerEmail: identity.email,
            subjectEmail: request.requesterEmail,
            subjectName: request.requesterName,
            subjectUnit: request.requesterUnitId,
            requestType: request.type.toLowerCase(),
            reviewNote: input.note ?? null,
            before: auditEntrySnapshot(request.idpEntry),
            ...(request.type === "EDIT" && request.proposedCategory &&
            request.proposedActivity && request.proposedDurationMinutes
              ? {
                  proposed: {
                    category: toCategorySlug(request.proposedCategory),
                    activity: request.proposedActivity,
                    durationMinutes: request.proposedDurationMinutes,
                  },
                }
              : {}),
          },
        },
      });

      const response = {
        id: request.id,
        status: input.decision,
        reviewedAt: now.toISOString(),
      };
      await transaction.idpMutationReceipt.create({
        data: mutationReceiptData(
          identity,
          idempotencyKey,
          operation,
          response,
        ),
      });

      if (approved && request.type === "DELETE") {
        await transaction.idpEntry.delete({ where: { id: request.idpEntryId } });
        return {
          response,
          storageKeys: request.idpEntry.documents.map(
            (document) => document.storageKey,
          ),
        };
      }
      return { response, storageKeys: [] as string[] };
    });

    const removed = await Promise.allSettled(
      result.storageKeys.map(deleteDocumentObject),
    );
    if (removed.some((item) => item.status === "rejected")) {
      console.warn("[storage] Some approved-delete documents could not be removed");
    }
    return result.response;
  } catch (error) {
    if (
      error instanceof RequestNoLongerPendingError ||
      isUniqueConstraintError(error)
    ) {
      const replay = await findIdempotentResponse<{
        id: string;
        status: "approved" | "rejected";
        reviewedAt: string;
      }>(identity, idempotencyKey, operation);
      if (replay) return replay;
    }
    throw error;
  }
}
