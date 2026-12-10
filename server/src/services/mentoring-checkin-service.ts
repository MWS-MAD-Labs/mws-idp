import { z } from "zod";
import { prisma } from "../lib/prisma";
import { listCentralMentees } from "../lib/central-access";
import type { AuthIdentity } from "../lib/auth";
import { findIdempotentResponse, mutationReceiptData } from "../lib/idempotency";

export const checkinInputSchema = z.object({
  staffPersonId: z.string().trim().min(1).max(191),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  status: z.enum(["COMPLETED", "RESCHEDULE", "NOT_ATTENDANCE", "CANCELLED", "NOT_YET", "NA"]),
  comment: z.string().trim().max(255).nullable().optional(),
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

function monthDate(value: string) {
  return new Date(`${value}-01T00:00:00.000Z`);
}

export async function listMentoringCheckins(identity: AuthIdentity) {
  const mentees = identity.role === "SUPER_ADMIN" ? null : await listCentralMentees(identity.personId);
  const allowed = mentees ? mentees.map((row) => row.mentee.person_id) : undefined;
  const rows = await prisma.mentoringCheckin.findMany({
    where: { centralOrganizationId: identity.organizationId, ...(allowed ? { staffPersonId: { in: allowed } } : {}) },
    orderBy: [{ month: "asc" }, { updatedAt: "desc" }],
  });
  return rows;
}

export async function saveMentoringCheckin(identity: AuthIdentity, input: z.infer<typeof checkinInputSchema>, idempotencyKey?: string) {
  const operation = "mentoring-checkin.save";
  if (idempotencyKey) {
    const previous = await findIdempotentResponse<Awaited<ReturnType<typeof prisma.mentoringCheckin.upsert>>>(identity, idempotencyKey, operation);
    if (previous) return previous;
  }
  if (identity.role !== "SUPER_ADMIN") {
    const allowed = await listCentralMentees(identity.personId);
    if (!allowed.some((row) => row.mentee.person_id === input.staffPersonId)) throw new Error("You can only update your assigned staff");
  }
  const result = await prisma.mentoringCheckin.upsert({
    where: { centralOrganizationId_staffPersonId_month: { centralOrganizationId: identity.organizationId, staffPersonId: input.staffPersonId, month: monthDate(input.month) } },
    create: { centralOrganizationId: identity.organizationId, staffPersonId: input.staffPersonId, mentorPersonId: identity.personId, month: monthDate(input.month), status: input.status, comment: input.comment?.trim() || null, sessionDate: input.sessionDate ? new Date(`${input.sessionDate}T00:00:00.000Z`) : null },
    update: { mentorPersonId: identity.personId, status: input.status, comment: input.comment?.trim() || null, sessionDate: input.sessionDate ? new Date(`${input.sessionDate}T00:00:00.000Z`) : null },
  });
  if (idempotencyKey) {
    await prisma.idpMutationReceipt.create({
      data: mutationReceiptData(identity, idempotencyKey, operation, result),
    });
  }
  return result;
}
