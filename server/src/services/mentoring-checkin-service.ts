import { z } from "zod";
import { prisma } from "../lib/prisma";
import { listCentralMentees } from "../lib/central-access";
import type { AuthIdentity } from "../lib/auth";

export const checkinInputSchema = z.object({
  staffPersonId: z.string().trim().min(1).max(191),
  month: z.string().regex(/^\d{4}-\d{2}$/),
  status: z.enum(["COMPLETED", "UNABLE_TO_MEET"]),
  comment: z.string().trim().min(1).max(2000),
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

function monthDate(value: string) {
  return new Date(`${value}-01T00:00:00.000Z`);
}

export async function listMentoringCheckins(identity: AuthIdentity, month: string) {
  const mentees = identity.role === "SUPER_ADMIN" ? null : await listCentralMentees(identity.personId);
  const allowed = mentees ? mentees.map((row) => row.mentee.person_id) : undefined;
  const rows = await prisma.mentoringCheckin.findMany({
    where: { centralOrganizationId: identity.organizationId, month: monthDate(month), ...(allowed ? { staffPersonId: { in: allowed } } : {}) },
    orderBy: { updatedAt: "desc" },
  });
  return rows;
}

export async function saveMentoringCheckin(identity: AuthIdentity, input: z.infer<typeof checkinInputSchema>) {
  if (identity.role !== "SUPER_ADMIN") {
    const allowed = await listCentralMentees(identity.personId);
    if (!allowed.some((row) => row.mentee.person_id === input.staffPersonId)) throw new Error("You can only update your assigned staff");
  }
  if (input.status === "COMPLETED" && !input.sessionDate) throw new Error("Session date is required");
  return prisma.mentoringCheckin.upsert({
    where: { centralOrganizationId_staffPersonId_month: { centralOrganizationId: identity.organizationId, staffPersonId: input.staffPersonId, month: monthDate(input.month) } },
    create: { centralOrganizationId: identity.organizationId, staffPersonId: input.staffPersonId, mentorPersonId: identity.personId, month: monthDate(input.month), status: input.status, comment: input.comment, sessionDate: input.sessionDate ? new Date(`${input.sessionDate}T00:00:00.000Z`) : null },
    update: { mentorPersonId: identity.personId, status: input.status, comment: input.comment, sessionDate: input.sessionDate ? new Date(`${input.sessionDate}T00:00:00.000Z`) : null },
  });
}
