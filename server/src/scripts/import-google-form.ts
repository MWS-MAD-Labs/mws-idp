import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { listCentralEmployees } from "../lib/central-access";
import { centralOrganizationId } from "../lib/central-config";
import { envValue } from "../lib/env";
import {
  copyGoogleDriveFile,
  deleteGoogleDriveFile,
  getGoogleDriveFileMetadata,
  type GoogleDriveFileMetadata,
} from "../lib/google-drive";
import {
  MAX_IDP_DURATION_MINUTES,
} from "../lib/idp-contract";
import { prisma } from "../lib/prisma";
import { IdpCategory } from "../generated/prisma/enums";
import { documentNameSlug } from "../services/document-service";

const MAX_DOCUMENTS = 5;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1_000;
const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

const CATEGORY_MAP: Record<string, IdpCategory> = {
  Career: IdpCategory.CAREER,
  "Physical Health": IdpCategory.PHYSICAL_HEALTH,
  Spirituality: IdpCategory.SPIRITUALITY,
  "Mental Health": IdpCategory.MENTAL_HEALTH,
  "Community Involvement": IdpCategory.COMMUNITY_INVOLVEMENT,
};

type CsvRow = {
  rowNumber: number;
  values: string[];
};

type Employee = {
  person_id: string;
  email: string;
  full_name: string;
  unit: string;
};

type ImportIssue = {
  row: number;
  code: string;
  detail?: string;
};

type PreparedDocument = {
  sourceFileId: string;
  metadata: GoogleDriveFileMetadata;
};

type PreparedRow = {
  rowNumber: number;
  sourceKey: string;
  employee: Employee;
  category: IdpCategory;
  activity: string;
  durationMinutes: number;
  createdAt: Date;
  documents: PreparedDocument[];
};

function argumentValue(name: string): string | null {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] ?? null : null;
}

export function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]!;
    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += character;
      }
      continue;
    }
    if (character === '"') quoted = true;
    else if (character === ",") {
      row.push(field);
      field = "";
    } else if (character === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("CSV contains an unterminated quoted field");
  if (field || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows;
}

function requiredColumn(
  header: string[],
  predicate: (value: string) => boolean,
  label: string,
): number {
  const index = header.findIndex(predicate);
  if (index < 0) throw new Error(`CSV column not found: ${label}`);
  return index;
}

export function parseGoogleFormTimestamp(value: string): Date | null {
  const match =
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2}):(\d{2})$/.exec(
      value.trim(),
    );
  if (!match) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const result = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second) - JAKARTA_OFFSET_MS,
  );
  const local = new Date(result.getTime() + JAKARTA_OFFSET_MS);
  return local.getUTCFullYear() === year &&
    local.getUTCMonth() + 1 === month &&
    local.getUTCDate() === day &&
    local.getUTCHours() === hour &&
    local.getUTCMinutes() === minute &&
    local.getUTCSeconds() === second
    ? result
    : null;
}

export function googleDriveFileId(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.hostname !== "drive.google.com") return null;
    const pathMatch = /\/d\/([A-Za-z0-9_-]+)/.exec(url.pathname);
    return pathMatch?.[1] ?? url.searchParams.get("id");
  } catch {
    return null;
  }
}

export function sourceKey(values: string[]): string {
  const digest = createHash("sha256")
    .update(values.map((value) => value.trim()).join("\u001f"))
    .digest("hex");
  return `GOOGLE_FORM_IMPORT:${digest}`;
}

function safeOriginalName(value: string): string {
  return (
    value.replaceAll("\\", "/").split("/").at(-1)?.trim() || "document"
  ).slice(0, 255);
}

async function allCentralEmployees(): Promise<Employee[]> {
  const employees: Employee[] = [];
  for (let page = 1; ; page += 1) {
    const result = await listCentralEmployees({ page, size: 100 });
    employees.push(...result.data);
    if (page >= result.paging.total_page || result.data.length === 0) break;
  }
  return employees;
}

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  mapper: (value: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= values.length) return;
      results[index] = await mapper(values[index]!, index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, worker),
  );
  return results;
}

async function prepareRows(filePath: string) {
  const source = await readFile(filePath, "utf8");
  const parsed = parseCsv(source);
  const header = parsed.shift();
  if (!header) throw new Error("CSV is empty");
  const rows: CsvRow[] = parsed
    .map((values, index) => ({ rowNumber: index + 2, values }))
    .filter(({ values }) => values.some((value) => value.trim()));
  const timestampIndex = requiredColumn(
    header,
    (value) => value === "Timestamp",
    "Timestamp",
  );
  const emailIndex = requiredColumn(
    header,
    (value) => value === "Email Address",
    "Email Address",
  );
  const categoryIndex = requiredColumn(
    header,
    (value) => value.startsWith("Which self-development area"),
    "development area",
  );
  const activityIndex = requiredColumn(
    header,
    (value) => value.startsWith("Please state the activities"),
    "activity",
  );
  const durationIndex = requiredColumn(
    header,
    (value) => value.startsWith("Approximately how much time"),
    "duration",
  );
  const evidenceIndex = requiredColumn(
    header,
    (value) => value.startsWith("Please upload any supporting"),
    "supporting documents",
  );

  console.info(`[import] Loading Central directory for ${rows.length} rows`);
  const employees = await allCentralEmployees();
  const employeeByEmail = new Map(
    employees.map((employee) => [employee.email.trim().toLowerCase(), employee]),
  );
  const issues: ImportIssue[] = [];
  const candidates: Array<Omit<PreparedRow, "documents"> & {
    sourceFileIds: string[];
  }> = [];

  for (const row of rows) {
    const email = (row.values[emailIndex] ?? "").trim().toLowerCase();
    const employee = employeeByEmail.get(email);
    const categoryValue = (row.values[categoryIndex] ?? "").trim();
    const category = CATEGORY_MAP[categoryValue];
    const activity = (row.values[activityIndex] ?? "").trim();
    const durationMinutes = Number((row.values[durationIndex] ?? "").trim());
    const createdAt = parseGoogleFormTimestamp(
      row.values[timestampIndex] ?? "",
    );
    const links = (row.values[evidenceIndex] ?? "")
      .split(/\s*,\s*/)
      .filter(Boolean);
    const sourceFileIds = links
      .map(googleDriveFileId)
      .filter((value): value is string => value !== null);

    if (!employee) issues.push({ row: row.rowNumber, code: "employee_not_found" });
    if (!category) issues.push({ row: row.rowNumber, code: "invalid_category" });
    if (activity.length < 3 || activity.length > 2_000) {
      issues.push({ row: row.rowNumber, code: "invalid_activity" });
    }
    if (
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 1 ||
      durationMinutes > MAX_IDP_DURATION_MINUTES
    ) {
      issues.push({
        row: row.rowNumber,
        code: "invalid_duration",
        detail: String(durationMinutes),
      });
    }
    if (!createdAt) issues.push({ row: row.rowNumber, code: "invalid_timestamp" });
    if (
      sourceFileIds.length !== links.length ||
      sourceFileIds.length < 1 ||
      sourceFileIds.length > MAX_DOCUMENTS
    ) {
      issues.push({ row: row.rowNumber, code: "invalid_evidence_links" });
    }
    if (
      !employee ||
      !category ||
      !createdAt ||
      activity.length < 3 ||
      activity.length > 2_000 ||
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 1 ||
      durationMinutes > MAX_IDP_DURATION_MINUTES ||
      sourceFileIds.length !== links.length ||
      sourceFileIds.length < 1 ||
      sourceFileIds.length > MAX_DOCUMENTS
    ) {
      continue;
    }
    candidates.push({
      rowNumber: row.rowNumber,
      sourceKey: sourceKey(row.values),
      employee,
      category,
      activity,
      durationMinutes,
      createdAt,
      sourceFileIds,
    });
  }

  const existingKeys = new Set(
    (
      await prisma.idpAuditLog.findMany({
        where: { eventKey: { in: candidates.map((row) => row.sourceKey) } },
        select: { eventKey: true },
      })
    )
      .map((row) => row.eventKey)
      .filter((value): value is string => value !== null),
  );
  const newCandidates = candidates.filter(
    (candidate) => !existingKeys.has(candidate.sourceKey),
  );
  const uniqueFileIds = [
    ...new Set(newCandidates.flatMap((row) => row.sourceFileIds)),
  ];
  console.info(
    `[import] Checking ${uniqueFileIds.length} Google Drive files (no files are copied during dry-run)`,
  );
  const metadataById = new Map<string, GoogleDriveFileMetadata>();
  const inaccessible = new Set<string>();
  await mapWithConcurrency(uniqueFileIds, 5, async (fileId, index) => {
    try {
      metadataById.set(
        fileId,
        await getGoogleDriveFileMetadata(fileId, { logError: false }),
      );
    } catch {
      inaccessible.add(fileId);
    }
    if ((index + 1) % 50 === 0 || index + 1 === uniqueFileIds.length) {
      console.info(
        `[import] Checked ${index + 1}/${uniqueFileIds.length} Drive files`,
      );
    }
  });

  const prepared: PreparedRow[] = [];
  for (const candidate of newCandidates) {
    const documents: PreparedDocument[] = [];
    let documentError = false;
    for (const fileId of candidate.sourceFileIds) {
      const metadata = metadataById.get(fileId);
      if (!metadata || inaccessible.has(fileId)) {
        issues.push({ row: candidate.rowNumber, code: "evidence_not_accessible" });
        documentError = true;
        continue;
      }
      if (!ALLOWED_MIME_TYPES.has(metadata.mimeType)) {
        issues.push({
          row: candidate.rowNumber,
          code: "unsupported_evidence_type",
          detail: metadata.mimeType,
        });
        documentError = true;
      }
      if (metadata.sizeBytes === null) {
        issues.push({ row: candidate.rowNumber, code: "evidence_size_unknown" });
        documentError = true;
      } else if (metadata.sizeBytes > MAX_FILE_SIZE) {
        issues.push({
          row: candidate.rowNumber,
          code: "evidence_over_5mb",
          detail: String(metadata.sizeBytes),
        });
        documentError = true;
      }
      documents.push({ sourceFileId: fileId, metadata });
    }
    if (!documentError) prepared.push({ ...candidate, documents });
  }

  return {
    sourceRows: rows.length,
    uniqueEmployees: new Set(
      candidates.map((candidate) => candidate.employee.person_id),
    ).size,
    existingRows: existingKeys.size,
    checkedFiles: uniqueFileIds.length,
    prepared,
    issues,
  };
}

async function applyRows(rows: PreparedRow[]) {
  let imported = 0;
  for (const row of rows) {
    const copiedFileIds: string[] = [];
    try {
      const folderName = documentNameSlug(row.employee.unit, "tanpa-unit");
      const copies: GoogleDriveFileMetadata[] = [];
      for (const document of row.documents) {
        const copied = await copyGoogleDriveFile(document.sourceFileId, {
          folderName,
          fileName: safeOriginalName(document.metadata.name),
        });
        if (copied.sizeBytes === null) {
          throw new Error("Copied Google Drive file has no size");
        }
        copiedFileIds.push(copied.id);
        copies.push(copied);
      }
      await prisma.$transaction(async (transaction) => {
        const entry = await transaction.idpEntry.create({
          data: {
            centralOrganizationId: centralOrganizationId(),
            centralPersonId: row.employee.person_id,
            category: row.category,
            activity: row.activity,
            durationMinutes: row.durationMinutes,
            createdAt: row.createdAt,
            updatedAt: row.createdAt,
            documents: {
              create: copies.map((copy) => ({
                storageKey: `gdrive:${copy.id}`,
                originalName: safeOriginalName(copy.name),
                mimeType: copy.mimeType,
                sizeBytes: copy.sizeBytes!,
                uploadedAt: row.createdAt,
              })),
            },
          },
        });
        await transaction.idpAuditLog.create({
          data: {
            centralOrganizationId: centralOrganizationId(),
            actorPersonId: row.employee.person_id,
            subjectPersonId: row.employee.person_id,
            idpEntryId: entry.id,
            action: "CREATE",
            category: row.category,
            durationMinutes: row.durationMinutes,
            eventKey: row.sourceKey,
            metadata: {
              source: "google-form-migration",
              sourceRow: row.rowNumber,
              actorEmail: row.employee.email,
              subjectEmail: row.employee.email,
              subjectName: row.employee.full_name,
              subjectUnit: row.employee.unit,
              activity: row.activity,
              documentCount: copies.length,
            },
            createdAt: row.createdAt,
          },
        });
      });
      imported += 1;
      if (imported % 25 === 0 || imported === rows.length) {
        console.info(`[import] Imported ${imported}/${rows.length} rows`);
      }
    } catch (error) {
      await Promise.allSettled(copiedFileIds.map(deleteGoogleDriveFile));
      throw new Error(
        `Import stopped at CSV row ${row.rowNumber}: ${error instanceof Error ? error.message : "unknown error"}`,
      );
    }
  }
  return imported;
}

async function main() {
  const filePath = argumentValue("--file");
  const apply = process.argv.includes("--apply");
  const skipInvalid = process.argv.includes("--skip-invalid");
  if (!filePath) {
    throw new Error(
      "Use --file <csv-path>; add --apply only after reviewing the dry-run",
    );
  }
  if (apply && envValue("ALLOW_GOOGLE_FORM_IMPORT") !== "1") {
    throw new Error("Set ALLOW_GOOGLE_FORM_IMPORT=1 before using --apply");
  }

  const result = await prepareRows(filePath);
  const issueCounts = Object.fromEntries(
    [...new Set(result.issues.map((issue) => issue.code))]
      .sort()
      .map((code) => [
        code,
        result.issues.filter((issue) => issue.code === code).length,
      ]),
  );
  console.info(
    JSON.stringify(
      {
        mode: apply ? "apply" : "dry-run",
        sourceRows: result.sourceRows,
        uniqueEmployees: result.uniqueEmployees,
        alreadyImported: result.existingRows,
        driveFilesChecked: result.checkedFiles,
        readyToImport: result.prepared.length,
        issueCounts,
        issues: result.issues,
      },
      null,
      2,
    ),
  );

  if (!apply) return;
  if (result.issues.length > 0 && !skipInvalid) {
    throw new Error(
      "Import has validation issues; correct the CSV or pass --skip-invalid after reviewing them",
    );
  }
  const imported = await applyRows(result.prepared);
  console.info(`[import] Completed: ${imported} rows imported`);
}

if (import.meta.main) {
  void main()
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
