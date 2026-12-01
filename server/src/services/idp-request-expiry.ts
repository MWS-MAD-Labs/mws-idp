import { prisma } from "../lib/prisma";

export async function expirePendingIdpRequests(now = new Date()) {
  const expired = await prisma.idpChangeRequest.findMany({
    where: { status: "PENDING", expiresAt: { lte: now } },
    include: { idpEntry: { select: { category: true, durationMinutes: true } } },
  });
  if (expired.length === 0) return 0;

  await prisma.$transaction(async (transaction) => {
    for (const request of expired) {
      const result = await transaction.idpChangeRequest.updateMany({
        where: {
          id: request.id,
          status: "PENDING",
          expiresAt: { lte: now },
        },
        data: {
          status: "REJECTED",
          reviewedAt: now,
          reviewNote: "Automatically rejected because it was not reviewed within 3 days.",
        },
      });
      if (result.count === 0) continue;
      await transaction.idpAuditLog.create({
        data: {
          centralOrganizationId: request.centralOrganizationId,
          actorPersonId: "system",
          subjectPersonId: request.requesterPersonId,
          idpEntryId: request.idpEntryId,
          action: request.type === "EDIT" ? "EXPIRE_EDIT" : "EXPIRE_DELETE",
          category: request.idpEntry.category,
          durationMinutes: request.idpEntry.durationMinutes,
          metadata: { requestId: request.id, reason: "review_deadline_exceeded" },
        },
      });
    }
  });
  return expired.length;
}

export async function cleanupIdempotencyReceipts(now = new Date()) {
  const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1_000);
  const result = await prisma.idpMutationReceipt.deleteMany({
    where: { createdAt: { lt: cutoff } },
  });
  return result.count;
}
