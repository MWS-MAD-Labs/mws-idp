import { z } from "zod";
import type { AuthIdentity } from "./auth";
import { prisma } from "./prisma";
import type { Prisma } from "../generated/prisma/client";

const idempotencyKeySchema = z.uuid();

export class IdempotencyConflictError extends Error {
  constructor() {
    super("This idempotency key has already been used for another operation");
    this.name = "IdempotencyConflictError";
  }
}

export function parseIdempotencyKey(value: string | undefined) {
  const result = idempotencyKeySchema.safeParse(value);
  return result.success ? result.data : null;
}

export function isUniqueConstraintError(error: unknown) {
  return typeof error === "object" && error !== null &&
    "code" in error && error.code === "P2002";
}

export async function findIdempotentResponse<T>(
  identity: AuthIdentity,
  key: string,
  operation: string,
): Promise<T | null> {
  const receipt = await prisma.idpMutationReceipt.findUnique({
    where: {
      centralOrganizationId_actorPersonId_idempotencyKey: {
        centralOrganizationId: identity.organizationId,
        actorPersonId: identity.personId,
        idempotencyKey: key,
      },
    },
  });
  if (!receipt) return null;
  if (receipt.operation !== operation) throw new IdempotencyConflictError();
  return receipt.response as T;
}

export function mutationReceiptData(
  identity: AuthIdentity,
  key: string,
  operation: string,
  response: unknown,
) {
  return {
    centralOrganizationId: identity.organizationId,
    actorPersonId: identity.personId,
    idempotencyKey: key,
    operation,
    response: response as Prisma.InputJsonValue,
  };
}
