import type { AuthIdentity } from "../lib/auth";
import { lookupCentralEmployee } from "../lib/central-access";
import {
  deleteDocumentObject,
  getDocumentObject,
  putDocumentObject,
} from "../lib/document-storage";
import { toCategorySlug } from "../lib/idp-contract";
import { prisma } from "../lib/prisma";
import type { IdpCategory } from "../generated/prisma/enums";
import {
  findIdempotentResponse,
  mutationReceiptData,
} from "../lib/idempotency";

const MAX_DOCUMENTS = 5;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

const documentExtensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

export class DocumentValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentValidationError";
  }
}

function safeOriginalName(name: string): string {
  const normalized = name.replaceAll("\\", "/").split("/").at(-1)?.trim();
  return (normalized || "document").slice(0, 255);
}

export function documentNameSlug(value: string, fallback: string): string {
  return (
    value
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || fallback
  );
}

export function googleDriveDocumentLocation(input: {
  unit: string | null | undefined;
  name: string | null | undefined;
  category: IdpCategory;
  mimeType: string;
}) {
  const unit = documentNameSlug(input.unit ?? "", "tanpa-unit");
  const name = documentNameSlug(input.name ?? "", "pengguna");
  const category = documentNameSlug(toCategorySlug(input.category), "lainnya");
  const extension = documentExtensions[input.mimeType] ?? "bin";
  return {
    folderName: unit,
    fileName: `${unit}_${name}_${category}.${extension}`,
  };
}

async function hasExpectedSignature(file: File): Promise<boolean> {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (file.type === "application/pdf") {
    return String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-";
  }
  if (file.type === "image/png") {
    return [137, 80, 78, 71, 13, 10, 26, 10].every(
      (value, index) => bytes[index] === value,
    );
  }
  return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
}

export async function validateDocumentFiles(files: File[]): Promise<void> {
  if (files.length === 0) {
    throw new DocumentValidationError("Select at least one document");
  }
  if (files.length > MAX_DOCUMENTS) {
    throw new DocumentValidationError(
      "A maximum of 5 documents can be uploaded",
    );
  }
  for (const file of files) {
    if (!allowedMimeTypes.has(file.type)) {
      throw new DocumentValidationError(
        `${safeOriginalName(file.name)}: only JPG, PNG, or PDF files are allowed`,
      );
    }
    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      throw new DocumentValidationError(
        `${safeOriginalName(file.name)}: maximum file size is 5 MB`,
      );
    }
    if (!(await hasExpectedSignature(file))) {
      throw new DocumentValidationError(
        `${safeOriginalName(file.name)}: file contents do not match its type`,
      );
    }
  }
}

function ownerWhere(identity: AuthIdentity, id: string) {
  return {
    id,
    centralOrganizationId: identity.organizationId,
    centralPersonId: identity.personId,
  };
}

function documentJson(document: {
  id: string;
  idpEntryId: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: Date;
}) {
  return {
    id: document.id,
    originalName: document.originalName,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    uploadedAt: document.uploadedAt.toISOString(),
    downloadUrl: `/api/idp/${document.idpEntryId}/documents/${document.id}/download`,
  };
}

export async function uploadOwnDocuments(
  identity: AuthIdentity,
  entryId: string,
  files: File[],
  idempotencyKey: string,
) {
  const operation = `UPLOAD_DOCUMENTS:${entryId}`;
  const cached = await findIdempotentResponse<
    Array<ReturnType<typeof documentJson>>
  >(identity, idempotencyKey, operation);
  if (cached) return cached;
  await validateDocumentFiles(files);
  const [entry, employee] = await Promise.all([
    prisma.idpEntry.findFirst({
      where: ownerWhere(identity, entryId),
      select: {
        id: true,
        category: true,
        activity: true,
        durationMinutes: true,
        createdAt: true,
        _count: { select: { documents: true } },
      },
    }),
    identity.source === "employee"
      ? lookupCentralEmployee(identity.personId)
      : Promise.resolve(null),
  ]);
  if (!entry) return null;
  if (
    entry._count.documents > 0 ||
    Date.now() - entry.createdAt.getTime() > 15 * 60 * 1_000
  ) {
    const replay = await findIdempotentResponse<
      Array<ReturnType<typeof documentJson>>
    >(identity, idempotencyKey, operation);
    if (replay) return replay;
    throw new DocumentValidationError(
      "Supporting documents can only be uploaded during the initial IDP submission",
    );
  }
  if (entry._count.documents + files.length > MAX_DOCUMENTS) {
    throw new DocumentValidationError(
      "This IDP entry can contain a maximum of 5 documents",
    );
  }

  const uploaded: Array<{ storageKey: string; file: File }> = [];
  try {
    for (const file of files) {
      const objectName = [
        identity.organizationId,
        identity.personId,
        entry.id,
        crypto.randomUUID(),
      ].join("/");
      const location = googleDriveDocumentLocation({
        unit: employee?.unit,
        name: employee?.full_name ?? identity.email.split("@")[0],
        category: entry.category,
        mimeType: file.type,
      });
      const storageKey = await putDocumentObject(objectName, file, location);
      uploaded.push({ storageKey, file });
    }

    const response = await prisma.$transaction(async (transaction) => {
      const currentCount = await transaction.idpDocument.count({
        where: { idpEntryId: entry.id },
      });
      if (currentCount + uploaded.length > MAX_DOCUMENTS) {
        throw new DocumentValidationError(
          "This IDP entry can contain a maximum of 5 documents",
        );
      }
      const created = [];
      for (const item of uploaded) {
        const document = await transaction.idpDocument.create({
          data: {
            idpEntryId: entry.id,
            storageKey: item.storageKey,
            originalName: safeOriginalName(item.file.name),
            mimeType: item.file.type,
            sizeBytes: item.file.size,
          },
        });
        await transaction.idpAuditLog.create({
          data: {
            centralOrganizationId: identity.organizationId,
            actorPersonId: identity.personId,
            subjectPersonId: identity.personId,
            idpEntryId: entry.id,
            action: "UPLOAD_DOCUMENT",
            category: entry.category,
            durationMinutes: entry.durationMinutes,
            metadata: {
              actorEmail: identity.email,
              subjectEmail: identity.email,
              actorRole: identity.role,
              activity: entry.activity,
              documentId: document.id,
              documentName: document.originalName,
              fileType: item.file.type,
              fileSizeBytes: item.file.size,
            },
          },
        });
        created.push(document);
      }
      const serialized = created.map(documentJson);
      await transaction.idpMutationReceipt.create({
        data: mutationReceiptData(
          identity,
          idempotencyKey,
          operation,
          serialized,
        ),
      });
      return serialized;
    });
    return response;
  } catch (error) {
    await Promise.allSettled(
      uploaded.map((item) => deleteDocumentObject(item.storageKey)),
    );
    const replay = await findIdempotentResponse<
      Array<ReturnType<typeof documentJson>>
    >(identity, idempotencyKey, operation);
    if (replay) return replay;
    throw error;
  }
}

export async function deleteOwnDocument(
  identity: AuthIdentity,
  entryId: string,
  documentId: string,
): Promise<boolean> {
  const result = await prisma.$transaction(async (transaction) => {
    const document = await transaction.idpDocument.findFirst({
      where: {
        id: documentId,
        idpEntryId: entryId,
        idpEntry: ownerWhere(identity, entryId),
      },
      include: {
        idpEntry: {
          select: { category: true, activity: true, durationMinutes: true },
        },
      },
    });
    if (!document) return null;
    await transaction.idpDocument.delete({ where: { id: document.id } });
    await transaction.idpAuditLog.create({
      data: {
        centralOrganizationId: identity.organizationId,
        actorPersonId: identity.personId,
        subjectPersonId: identity.personId,
        idpEntryId: entryId,
        action: "DELETE_DOCUMENT",
        category: document.idpEntry.category,
        durationMinutes: document.idpEntry.durationMinutes,
        metadata: {
          actorEmail: identity.email,
          subjectEmail: identity.email,
          actorRole: identity.role,
          activity: document.idpEntry.activity,
          documentId: document.id,
          documentName: document.originalName,
          fileType: document.mimeType,
          fileSizeBytes: document.sizeBytes,
        },
      },
    });
    return document.storageKey;
  });
  if (!result) return false;
  try {
    await deleteDocumentObject(result);
  } catch {
    console.warn(
      `[storage] Orphaned object after document deletion: ${result}`,
    );
  }
  return true;
}

export async function downloadDocument(
  identity: AuthIdentity,
  entryId: string,
  documentId: string,
) {
  return downloadDocumentForPerson(
    identity,
    identity.personId,
    entryId,
    documentId,
  );
}

export async function downloadDocumentForPerson(
  identity: AuthIdentity,
  personId: string,
  entryId: string,
  documentId: string,
) {
  const document = await prisma.idpDocument.findFirst({
    where: {
      id: documentId,
      idpEntryId: entryId,
      idpEntry: {
        id: entryId,
        centralOrganizationId: identity.organizationId,
        centralPersonId: personId,
      },
    },
    include: {
      idpEntry: {
        select: {
          centralPersonId: true,
          category: true,
          activity: true,
          durationMinutes: true,
        },
      },
    },
  });
  if (!document) return null;

  const data = await getDocumentObject(document.storageKey);
  await prisma.idpAuditLog.create({
    data: {
      centralOrganizationId: identity.organizationId,
      actorPersonId: identity.personId,
      subjectPersonId: document.idpEntry.centralPersonId,
      idpEntryId: entryId,
      action: "DOWNLOAD_DOCUMENT",
      category: document.idpEntry.category,
      durationMinutes: document.idpEntry.durationMinutes,
      metadata: {
        actorEmail: identity.email,
        subjectEmail: identity.email,
        actorRole: identity.role,
        activity: document.idpEntry.activity,
        documentId: document.id,
        documentName: document.originalName,
        fileType: document.mimeType,
        fileSizeBytes: document.sizeBytes,
      },
    },
  });
  return {
    data,
    mimeType: document.mimeType,
    originalName: document.originalName,
  };
}
