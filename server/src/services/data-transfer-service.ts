import { createHash } from "node:crypto";
import ExcelJS from "exceljs";
import type { AuthIdentity } from "../lib/auth";
import {
  canAccessAllStaffUnits,
  listCentralEmployees,
  lookupCentralEmployee,
} from "../lib/central-access";
import {
  copyGoogleDriveFile,
  deleteGoogleDriveFile,
  getGoogleDriveFileMetadata,
  type GoogleDriveFileMetadata,
} from "../lib/google-drive";
import {
  MAX_IDP_DURATION_MINUTES,
  toCategorySlug,
} from "../lib/idp-contract";
import { prisma } from "../lib/prisma";
import { academicYearForDate } from "../lib/academic-years";
import { IdpCategory } from "../generated/prisma/enums";
import { documentNameSlug } from "./document-service";
import {
  googleDriveFileId,
  parseCsv,
  parseGoogleFormTimestamp,
} from "../scripts/import-google-form";

const MAX_IMPORT_FILE_SIZE = 15 * 1024 * 1024;
const MAX_DOCUMENTS = 5;
const IMPORT_BATCH_SIZE = 10;

type Employee = {
  person_id: string;
  email: string;
  full_name: string;
  unit: string;
  unit_id: string;
};

type ImportIssue = {
  row: number;
  field: string;
  message: string;
};

type ImportRow = {
  rowNumber: number;
  sourceKey: string;
  sourceEntryId: string | null;
  email: string;
  employee: Employee | null;
  category: IdpCategory | null;
  activity: string;
  durationMinutes: number;
  createdAt: Date | null;
  evidenceUrls: string[];
  evidenceIds: string[];
  issues: ImportIssue[];
};

type PreparedDocument = {
  sourceId: string;
  metadata: GoogleDriveFileMetadata;
};

type PreparedRow = ImportRow & {
  employee: Employee;
  category: IdpCategory;
  createdAt: Date;
  documents: PreparedDocument[];
};

export class DataTransferValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DataTransferValidationError";
  }
}

function safeFileName(value: string) {
  return (
    value.replaceAll("\\", "/").split("/").at(-1)?.trim() || "document"
  ).slice(0, 255);
}

function normalizedHeader(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (typeof object.text === "string") return object.text;
    if (typeof object.result === "string" || typeof object.result === "number") {
      return String(object.result);
    }
    if (Array.isArray(object.richText)) {
      return object.richText
        .map((part) =>
          part && typeof part === "object" && "text" in part
            ? String((part as { text: unknown }).text)
            : "",
        )
        .join("");
    }
  }
  return String(value);
}

async function spreadsheetRows(file: File): Promise<unknown[][]> {
  if (file.size < 1) throw new DataTransferValidationError("The selected file is empty");
  if (file.size > MAX_IMPORT_FILE_SIZE) {
    throw new DataTransferValidationError("The import file must not exceed 15 MB");
  }
  const extension = file.name.split(".").at(-1)?.toLowerCase();
  if (extension === "csv" || file.type.includes("csv")) {
    return parseCsv(await file.text());
  }
  if (extension !== "xlsx" && !file.type.includes("spreadsheet")) {
    throw new DataTransferValidationError("Use a CSV or XLSX file");
  }
  try {
    const workbook = new ExcelJS.Workbook();
    const data = Buffer.from(await file.arrayBuffer()) as unknown as Parameters<
      typeof workbook.xlsx.load
    >[0];
    await workbook.xlsx.load(data);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error("missing worksheet");
    const rows: unknown[][] = [];
    for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber += 1) {
      const row = worksheet.getRow(rowNumber);
      const values: unknown[] = [];
      for (let column = 1; column <= worksheet.columnCount; column += 1) {
        values.push(row.getCell(column).value);
      }
      rows.push(values);
    }
    return rows;
  } catch {
    throw new DataTransferValidationError("The XLSX file could not be read");
  }
}

function requiredColumn(
  header: string[],
  predicates: Array<(value: string) => boolean>,
  label: string,
) {
  const index = header.findIndex((value) => predicates.some((predicate) => predicate(value)));
  if (index < 0) throw new DataTransferValidationError(`Required column not found: ${label}`);
  return index;
}

function optionalColumn(header: string[], names: string[]) {
  const normalizedNames = new Set(names.map(normalizedHeader));
  return header.findIndex((value) => normalizedNames.has(normalizedHeader(value)));
}

function parseCategory(value: string): IdpCategory | null {
  const normalized = normalizedHeader(value);
  const categories: Record<string, IdpCategory> = {
    career: IdpCategory.CAREER,
    "physical health": IdpCategory.PHYSICAL_HEALTH,
    spirituality: IdpCategory.SPIRITUALITY,
    "mental health": IdpCategory.MENTAL_HEALTH,
    community: IdpCategory.COMMUNITY_INVOLVEMENT,
    "community involvement": IdpCategory.COMMUNITY_INVOLVEMENT,
  };
  return categories[normalized] ?? null;
}

function jakartaDateFromExcel(value: Date) {
  const utcValue = Date.UTC(
    value.getUTCFullYear(),
    value.getUTCMonth(),
    value.getUTCDate(),
    value.getUTCHours(),
    value.getUTCMinutes(),
    value.getUTCSeconds(),
  );
  return new Date(utcValue - 7 * 60 * 60 * 1_000);
}

export function parseImportDate(
  value: unknown,
  options: { allowGoogleFormTimestamp?: boolean } = {},
): Date | null {
  if (value instanceof Date) return jakartaDateFromExcel(value);
  const text = cellText(value).trim();
  if (options.allowGoogleFormTimestamp) {
    const googleDate = parseGoogleFormTimestamp(text);
    if (googleDate) return googleDate;
  }
  const jakartaMatch = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text);
  if (jakartaMatch) {
    const year = Number(jakartaMatch[1]);
    const month = Number(jakartaMatch[2]);
    const day = Number(jakartaMatch[3]);
    const hour = Number(jakartaMatch[4]);
    const minute = Number(jakartaMatch[5]);
    const second = Number(jakartaMatch[6] ?? 0);
    const result = new Date(
      Date.UTC(
        year,
        month - 1,
        day,
        hour,
        minute,
        second,
      ) - 7 * 60 * 60 * 1_000,
    );
    const local = new Date(result.getTime() + 7 * 60 * 60 * 1_000);
    return local.getUTCFullYear() === year &&
      local.getUTCMonth() + 1 === month &&
      local.getUTCDate() === day &&
      local.getUTCHours() === hour &&
      local.getUTCMinutes() === minute &&
      local.getUTCSeconds() === second
      ? result
      : null;
  }
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
      text,
    )
  ) {
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function importSourceKey(values: string[]) {
  const digest = createHash("sha256")
    .update(values.map((value) => value.trim()).join("\u001f"))
    .digest("hex");
  return `DATA_TRANSFER_IMPORT:${digest}`;
}

async function employeesForDirectory(unitId?: string) {
  const employees: Employee[] = [];
  for (let page = 1; ; page += 1) {
    const result = await listCentralEmployees({ page, size: 100, unitId });
    employees.push(...result.data);
    if (page >= result.paging.total_page) break;
  }
  return employees;
}

async function importRows(file: File): Promise<ImportRow[]> {
  const sourceRows = await spreadsheetRows(file);
  if (sourceRows.length < 2) {
    throw new DataTransferValidationError("The spreadsheet does not contain any data rows");
  }
  const header = sourceRows[0]!.map(cellText);
  const emailIndex = requiredColumn(
    header,
    [
      (value) => ["email", "email address"].includes(normalizedHeader(value)),
    ],
    "Email",
  );
  const categoryIndex = requiredColumn(
    header,
    [
      (value) => normalizedHeader(value) === "category",
      (value) => normalizedHeader(value).includes("self development area"),
    ],
    "Category",
  );
  const activityIndex = requiredColumn(
    header,
    [
      (value) => normalizedHeader(value) === "activity",
      (value) => normalizedHeader(value).startsWith("please state the activities"),
    ],
    "Activity",
  );
  const durationIndex = requiredColumn(
    header,
    [
      (value) => ["duration", "duration minutes"].includes(normalizedHeader(value)),
      (value) => normalizedHeader(value).startsWith("approximately how much time"),
    ],
    "Duration Minutes",
  );
  const dateIndex = requiredColumn(
    header,
    [
      (value) => ["date", "timestamp", "created at", "date asia jakarta"].includes(normalizedHeader(value)),
    ],
    "Date",
  );
  const allowGoogleFormTimestamp =
    normalizedHeader(header[dateIndex] ?? "") === "timestamp";
  const evidenceIndex = requiredColumn(
    header,
    [
      (value) => ["evidence urls", "evidence links", "supporting documents"].includes(normalizedHeader(value)),
      (value) => normalizedHeader(value).startsWith("please upload any supporting"),
    ],
    "Evidence URLs",
  );
  const sourceEntryIndex = optionalColumn(header, ["Source Entry ID", "Entry ID"]);
  const employees = await employeesForDirectory();
  const employeesByEmail = new Map(
    employees.map((employee) => [employee.email.trim().toLowerCase(), employee]),
  );

  return sourceRows.slice(1).flatMap((values, index) => {
    const rowNumber = index + 2;
    const strings = values.map(cellText);
    if (strings.every((value) => !value.trim())) return [];
    const email = (strings[emailIndex] ?? "").trim().toLowerCase();
    const employee = employeesByEmail.get(email) ?? null;
    const category = parseCategory(strings[categoryIndex] ?? "");
    const activity = (strings[activityIndex] ?? "").trim();
    const durationMinutes = Number((strings[durationIndex] ?? "").trim());
    const createdAt = parseImportDate(values[dateIndex], {
      allowGoogleFormTimestamp,
    });
    const evidenceUrls = (strings[evidenceIndex] ?? "")
      .split(/\s*[,\n]\s*/)
      .map((value) => value.trim())
      .filter(Boolean);
    const evidenceIds = evidenceUrls
      .map(googleDriveFileId)
      .filter((value): value is string => value !== null);
    const sourceEntryId = sourceEntryIndex >= 0
      ? (strings[sourceEntryIndex] ?? "").trim() || null
      : null;
    const issues: ImportIssue[] = [];
    if (!employee) issues.push({ row: rowNumber, field: "email", message: "Employee was not found in Central" });
    if (!category) issues.push({ row: rowNumber, field: "category", message: "Category is not recognized" });
    if (activity.length < 3 || activity.length > 2_000) {
      issues.push({ row: rowNumber, field: "activity", message: "Activity must contain 3–2,000 characters" });
    }
    if (
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 1 ||
      durationMinutes > MAX_IDP_DURATION_MINUTES
    ) {
      issues.push({
        row: rowNumber,
        field: "duration",
        message: `Duration must be a whole number between 1 and ${MAX_IDP_DURATION_MINUTES.toLocaleString("id-ID")} minutes`,
      });
    }
    if (!createdAt) issues.push({ row: rowNumber, field: "date", message: "Date is invalid" });
    if (evidenceUrls.length < 1 || evidenceUrls.length > MAX_DOCUMENTS) {
      issues.push({ row: rowNumber, field: "evidence", message: "Provide 1–5 evidence links" });
    } else if (evidenceIds.length !== evidenceUrls.length) {
      issues.push({ row: rowNumber, field: "evidence", message: "Every evidence link must be a Google Drive URL" });
    }
    return [{
      rowNumber,
      sourceKey: importSourceKey([
        strings[dateIndex] ?? "",
        email,
        strings[categoryIndex] ?? "",
        activity,
        String(durationMinutes),
        evidenceUrls.join(","),
      ]),
      sourceEntryId,
      email,
      employee,
      category,
      activity,
      durationMinutes,
      createdAt,
      evidenceUrls,
      evidenceIds,
      issues,
    }];
  });
}

async function mapWithConcurrency<T>(
  values: T[],
  concurrency: number,
  run: (value: T) => Promise<void>,
) {
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, values.length) }, async () => {
      while (cursor < values.length) {
        const index = cursor;
        cursor += 1;
        await run(values[index]!);
      }
    }),
  );
}

async function prepareRows(
  rows: ImportRow[],
  checkDocuments: boolean,
  organizationId: string,
) {
  const sourceKeys = rows.map((row) => row.sourceKey);
  const sourceEntryIds = rows
    .map((row) => row.sourceEntryId)
    .filter(
      (value): value is string =>
        typeof value === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value),
    );
  const [existingAudit, existingEntries] = await Promise.all([
    prisma.idpAuditLog.findMany({
      where: { eventKey: { in: sourceKeys } },
      select: { eventKey: true },
    }),
    sourceEntryIds.length > 0
      ? prisma.idpEntry.findMany({
          where: {
            centralOrganizationId: organizationId,
            id: { in: sourceEntryIds },
          },
          select: { id: true },
        })
      : [],
  ]);
  const existingKeys = new Set(existingAudit.flatMap((item) => item.eventKey ? [item.eventKey] : []));
  const existingIds = new Set(existingEntries.map((item) => item.id));
  const candidates = rows.filter(
    (row) =>
      row.issues.length === 0 &&
      !existingKeys.has(row.sourceKey) &&
      !(row.sourceEntryId && existingIds.has(row.sourceEntryId)),
  );
  const metadata = new Map<string, GoogleDriveFileMetadata>();
  if (checkDocuments) {
    const fileIds = [...new Set(candidates.flatMap((row) => row.evidenceIds))];
    await mapWithConcurrency(fileIds, 8, async (fileId) => {
      try {
        metadata.set(
          fileId,
          await getGoogleDriveFileMetadata(fileId, { logError: false }),
        );
      } catch {
        metadata.set(fileId, {
          id: fileId,
          name: "",
          mimeType: "",
          sizeBytes: null,
        });
      }
    });
  }
  const prepared: PreparedRow[] = [];
  for (const row of candidates) {
    const documents: PreparedDocument[] = [];
    if (checkDocuments) {
      for (const sourceId of row.evidenceIds) {
        const file = metadata.get(sourceId);
        if (!file?.name) {
          row.issues.push({ row: row.rowNumber, field: "evidence", message: "Evidence is not accessible to the IDP service account" });
          continue;
        }
        if (file.sizeBytes === null) {
          row.issues.push({ row: row.rowNumber, field: "evidence", message: "Evidence size is unavailable" });
        }
        documents.push({ sourceId, metadata: file });
      }
    }
    if (
      row.issues.length === 0 &&
      row.employee &&
      row.category &&
      row.createdAt &&
      (!checkDocuments || documents.length === row.evidenceIds.length)
    ) {
      prepared.push({ ...row, employee: row.employee, category: row.category, createdAt: row.createdAt, documents });
    }
  }
  return {
    prepared,
    existing: rows.length - candidates.length - rows.filter((row) => row.issues.length > 0).length,
  };
}

export async function previewDataImport(identity: AuthIdentity, file: File) {
  const rows = await importRows(file);
  const { prepared } = await prepareRows(rows, true, identity.organizationId);
  const issues = rows.flatMap((row) => row.issues);
  const existing = rows.filter((row) => row.issues.length === 0).length - prepared.length;
  return {
    summary: {
      totalRows: rows.length,
      validRows: prepared.length,
      invalidRows: new Set(issues.map((issue) => issue.row)).size,
      existingRows: Math.max(0, existing),
      documentCount: prepared.reduce((total, row) => total + row.documents.length, 0),
    },
    issues: issues.slice(0, 250),
    issueCount: issues.length,
    batchSize: IMPORT_BATCH_SIZE,
  };
}

export async function importDataBatch(
  identity: AuthIdentity,
  file: File,
  offset: number,
  limit = IMPORT_BATCH_SIZE,
) {
  const rows = await importRows(file);
  const batch = rows.slice(offset, offset + limit);
  const { prepared } = await prepareRows(
    batch,
    true,
    identity.organizationId,
  );
  const preparedByRow = new Map(prepared.map((row) => [row.rowNumber, row]));
  let imported = 0;
  let skipped = 0;
  const issues: ImportIssue[] = [];

  for (const sourceRow of batch) {
    const row = preparedByRow.get(sourceRow.rowNumber);
    if (!row) {
      if (sourceRow.issues.length > 0) issues.push(...sourceRow.issues);
      else skipped += 1;
      continue;
    }
    const copiedIds: string[] = [];
    try {
      const copies: GoogleDriveFileMetadata[] = [];
      for (const document of row.documents) {
        const copy = await copyGoogleDriveFile(document.sourceId, {
          folderName: documentNameSlug(row.employee.unit, "tanpa-unit"),
          fileName: safeFileName(document.metadata.name),
        });
        if (copy.sizeBytes === null) throw new Error("Copied evidence size is unavailable");
        copiedIds.push(copy.id);
        copies.push(copy);
      }
      await prisma.$transaction(async (transaction) => {
        const academicYear = row.createdAt
          ? await academicYearForDate(row.createdAt)
          : { academicYearId: null, academicYearName: null };
        const entry = await transaction.idpEntry.create({
          data: {
            centralOrganizationId: identity.organizationId,
            centralPersonId: row.employee.person_id,
            category: row.category,
            activity: row.activity,
            durationMinutes: row.durationMinutes,
            ...academicYear,
            createdAt: row.createdAt,
            updatedAt: row.createdAt,
            documents: {
              create: copies.map((copy) => ({
                storageKey: `gdrive:${copy.id}`,
                originalName: safeFileName(copy.name),
                mimeType: copy.mimeType,
                sizeBytes: copy.sizeBytes!,
                uploadedAt: row.createdAt,
              })),
            },
          },
        });
        await transaction.idpAuditLog.create({
          data: {
            centralOrganizationId: identity.organizationId,
            actorPersonId: identity.personId,
            subjectPersonId: row.employee.person_id,
            idpEntryId: entry.id,
            action: "CREATE",
            category: row.category,
            durationMinutes: row.durationMinutes,
            eventKey: row.sourceKey,
            metadata: {
              source: "admin-data-import",
              sourceRow: row.rowNumber,
              actorEmail: identity.email,
              actorRole: identity.role,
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
    } catch (error) {
      await Promise.allSettled(copiedIds.map(deleteGoogleDriveFile));
      const duplicate = await prisma.idpAuditLog.findUnique({
        where: { eventKey: row.sourceKey },
        select: { id: true },
      });
      if (duplicate) skipped += 1;
      else {
        issues.push({
          row: row.rowNumber,
          field: "import",
          message: error instanceof Error ? error.message : "Import failed",
        });
      }
    }
  }
  return {
    totalRows: rows.length,
    offset,
    processed: batch.length,
    nextOffset: Math.min(rows.length, offset + batch.length),
    done: offset + batch.length >= rows.length,
    imported,
    skipped,
    issues,
  };
}

export function styleWorksheet(worksheet: ExcelJS.Worksheet) {
  worksheet.views = [{ state: "frozen", ySplit: 1 }];
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: worksheet.columnCount },
  };
  const header = worksheet.getRow(1);
  header.height = 24;
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF751735" } };
  header.alignment = { vertical: "middle" };
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1 && rowNumber % 2 === 0) {
      row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFBF4F6" } };
    }
    row.alignment = { vertical: "top", wrapText: true };
  });
}

type IdpExportRow = {
  id: string;
  email: string;
  name: string;
  unit: string;
  category: string;
  activity: string;
  durationMinutes: number;
  durationHours: number;
  createdAt: Date;
  updatedAt: Date;
  documentCount: number;
  documentNames: string;
};

export type DataExportFormat = "csv" | "xlsx";

const exportHeaders = [
  "Entry ID",
  "Employee Email",
  "Employee Name",
  "Unit",
  "Category",
  "Activity",
  "Duration Minutes",
  "Duration Hours",
  "Created At (Asia/Jakarta)",
  "Updated At (Asia/Jakarta)",
  "Document Count",
  "Document Names",
] as const;

function jakartaDateTime(value: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(value)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

function csvCell(value: string | number) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function serializeIdpExportCsv(rows: IdpExportRow[]) {
  const body = rows.map((row) => [
    row.id,
    row.email,
    row.name,
    row.unit,
    row.category,
    row.activity,
    row.durationMinutes,
    row.durationHours,
    jakartaDateTime(row.createdAt),
    jakartaDateTime(row.updatedAt),
    row.documentCount,
    row.documentNames,
  ]);
  return `\uFEFF${[exportHeaders, ...body]
    .map((values) => values.map(csvCell).join(","))
    .join("\r\n")}\r\n`;
}

async function exportRows(identity: AuthIdentity) {
  const viewer = await lookupCentralEmployee(identity.personId);
  const allUnits = canAccessAllStaffUnits(identity.role);
  const unitId = allUnits ? undefined : viewer?.unit_id.trim();
  if (!allUnits && !unitId) {
    throw new DataTransferValidationError("Your Central unit is unavailable for export");
  }
  const employees = await employeesForDirectory(unitId);
  const employeesByPerson = new Map(employees.map((employee) => [employee.person_id, employee]));
  const entries = await prisma.idpEntry.findMany({
    where: {
      centralOrganizationId: identity.organizationId,
      centralPersonId: { in: employees.map((employee) => employee.person_id) },
    },
    include: { documents: { orderBy: { uploadedAt: "asc" } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const rows: IdpExportRow[] = entries.map((entry) => {
    const employee = employeesByPerson.get(entry.centralPersonId);
    return {
      id: entry.id,
      email: employee?.email ?? "",
      name: employee?.full_name ?? entry.centralPersonId,
      unit: employee?.unit ?? "",
      category: toCategorySlug(entry.category),
      activity: entry.activity,
      durationMinutes: entry.durationMinutes,
      durationHours: Number((entry.durationMinutes / 60).toFixed(2)),
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
      documentCount: entry.documents.length,
      documentNames: entry.documents
        .map((document) => document.originalName)
        .join("\n"),
    };
  });
  return { rows, entries, viewer, allUnits };
}

export async function exportIdpData(
  identity: AuthIdentity,
  format: DataExportFormat,
) {
  const { rows, entries, viewer, allUnits } = await exportRows(identity);
  if (format === "csv") {
    return new TextEncoder().encode(serializeIdpExportCsv(rows));
  }
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "MWS IDP";
  workbook.created = new Date();
  const sheet = workbook.addWorksheet("IDP Data");
  sheet.columns = [
    { header: "Entry ID", key: "id", width: 38 },
    { header: "Employee Email", key: "email", width: 32 },
    { header: "Employee Name", key: "name", width: 28 },
    { header: "Unit", key: "unit", width: 24 },
    { header: "Category", key: "category", width: 24 },
    { header: "Activity", key: "activity", width: 60 },
    { header: "Duration Minutes", key: "duration", width: 20 },
    { header: "Duration Hours", key: "hours", width: 18 },
    { header: "Created At", key: "createdAt", width: 23 },
    { header: "Updated At", key: "updatedAt", width: 23 },
    { header: "Document Count", key: "documentCount", width: 18 },
    { header: "Document Names", key: "documents", width: 55 },
  ];
  for (const row of rows) {
    sheet.addRow({
      id: row.id,
      email: row.email,
      name: row.name,
      unit: row.unit,
      category: row.category,
      activity: row.activity,
      duration: row.durationMinutes,
      hours: row.durationHours,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      documentCount: row.documentCount,
      documents: row.documentNames,
    });
  }
  sheet.getColumn("createdAt").numFmt = "dd mmm yyyy hh:mm";
  sheet.getColumn("updatedAt").numFmt = "dd mmm yyyy hh:mm";
  styleWorksheet(sheet);
  const summary = workbook.addWorksheet("Summary");
  summary.columns = [{ width: 28 }, { width: 22 }];
  summary.addRows([
    ["Metric", "Value"],
    ["Exported entries", entries.length],
    ["Employees", new Set(entries.map((entry) => entry.centralPersonId)).size],
    ["Total duration (minutes)", entries.reduce((sum, entry) => sum + entry.durationMinutes, 0)],
    ["Generated at", new Date()],
    ["Scope", allUnits ? "All accessible units" : viewer?.unit ?? "Own unit"],
  ]);
  summary.getCell("B5").numFmt = "dd mmm yyyy hh:mm";
  styleWorksheet(summary);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
