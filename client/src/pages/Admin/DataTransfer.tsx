import {
  AlertCircle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  LoaderCircle,
  ShieldCheck,
  UploadCloud,
} from "lucide-react";
import { useRef, useState } from "react";
import { useAuth } from "../../contexts/auth";
import { apiRequest, apiUrl } from "../../lib/api";

type ExportFormat = "csv" | "xlsx";

type ImportIssue = {
  row: number;
  field: string;
  message: string;
};

type ImportPreview = {
  summary: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    existingRows: number;
    documentCount: number;
  };
  issues: ImportIssue[];
  issueCount: number;
  batchSize: number;
};

type ImportBatch = {
  totalRows: number;
  offset: number;
  processed: number;
  nextOffset: number;
  done: boolean;
  imported: number;
  skipped: number;
  issues: ImportIssue[];
};

type MigrationProgress = {
  totalRows: number;
  processedRows: number;
  importedRows: number;
  skippedRows: number;
  nextOffset: number;
  issues: ImportIssue[];
};

const MAX_FILE_SIZE = 15 * 1024 * 1024;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function downloadName(response: Response, fallback: string) {
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return fallback;
    }
  }
  return /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? fallback;
}

function fileSize(value: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
  }).format(value / 1024 / 1024);
}

export default function DataTransfer() {
  const auth = useAuth();
  const isSuperAdmin =
    auth.status === "authenticated" && auth.session.role === "SUPER_ADMIN";
  const inputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [exportError, setExportError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [previewState, setPreviewState] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [previewError, setPreviewError] = useState("");
  const [migrationState, setMigrationState] = useState<
    "idle" | "running" | "completed" | "error"
  >("idle");
  const [migrationError, setMigrationError] = useState("");
  const [progress, setProgress] = useState<MigrationProgress | null>(null);

  async function exportData(format: ExportFormat) {
    setExporting(format);
    setExportError("");
    try {
      const response = await fetch(
        apiUrl(`/api/admin/data-transfer/export?format=${format}`),
        {
          credentials: "include",
          headers: { Accept: format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
          signal: AbortSignal.timeout(120_000),
        },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(payload?.error?.message || "The export could not be generated.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = downloadName(response, `mws-idp-export.${format}`);
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setExportError(errorMessage(error, "The export could not be generated."));
    } finally {
      setExporting(null);
    }
  }

  function selectFile(selected: File | null) {
    setFileError("");
    setPreview(null);
    setPreviewState("idle");
    setPreviewError("");
    setMigrationState("idle");
    setMigrationError("");
    setProgress(null);
    if (!selected) {
      setFile(null);
      return;
    }
    const extension = selected.name.split(".").at(-1)?.toLowerCase();
    if (extension !== "csv" && extension !== "xlsx") {
      setFile(null);
      setFileError("Select the CSV or XLSX response file exported from Google Forms.");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    if (selected.size < 1 || selected.size > MAX_FILE_SIZE) {
      setFile(null);
      setFileError("The migration file must be between 1 byte and 15 MB.");
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setFile(selected);
  }

  async function previewMigration() {
    if (!file) return;
    setPreviewState("loading");
    setPreviewError("");
    setMigrationState("idle");
    setProgress(null);
    const body = new FormData();
    body.append("file", file);
    try {
      const result = await apiRequest<{ data: ImportPreview }>(
        "/api/admin/data-transfer/preview",
        {
          method: "POST",
          body,
          timeoutMs: 120_000,
          retries: 0,
        },
      );
      setPreview(result.data);
      setPreviewState("ready");
    } catch (error) {
      setPreviewState("error");
      setPreviewError(errorMessage(error, "The migration file could not be checked."));
    }
  }

  async function runMigration() {
    if (!file || !preview || preview.summary.invalidRows > 0) return;
    setMigrationState("running");
    setMigrationError("");
    let aggregate: MigrationProgress = progress ?? {
      totalRows: preview.summary.totalRows,
      processedRows: 0,
      importedRows: 0,
      skippedRows: 0,
      nextOffset: 0,
      issues: [],
    };

    try {
      while (aggregate.nextOffset < aggregate.totalRows) {
        const body = new FormData();
        body.append("file", file);
        const result = await apiRequest<{ data: ImportBatch }>(
          `/api/admin/data-transfer/import?offset=${aggregate.nextOffset}&limit=${preview.batchSize}`,
          {
            method: "POST",
            body,
            timeoutMs: 120_000,
            retries: 0,
          },
        );
        const batch = result.data;
        if (!batch.done && batch.nextOffset <= aggregate.nextOffset) {
          throw new Error("The migration did not advance to the next batch.");
        }
        aggregate = {
          totalRows: batch.totalRows,
          processedRows: batch.nextOffset,
          importedRows: aggregate.importedRows + batch.imported,
          skippedRows: aggregate.skippedRows + batch.skipped,
          nextOffset: batch.nextOffset,
          issues: [...aggregate.issues, ...batch.issues],
        };
        setProgress(aggregate);
        if (batch.done) break;
      }
      setMigrationState("completed");
    } catch (error) {
      setProgress(aggregate);
      setMigrationState("error");
      setMigrationError(
        errorMessage(error, "Migration stopped before every row was processed."),
      );
    }
  }

  const migrationReady =
    previewState === "ready" &&
    preview !== null &&
    preview.summary.invalidRows === 0 &&
    preview.summary.validRows > 0;
  const percentage = progress?.totalRows
    ? Math.round((progress.processedRows / progress.totalRows) * 100)
    : 0;

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <header className="border-b border-stone-200 px-5 py-5 sm:px-6 lg:px-8">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <DatabaseBackup aria-hidden="true" size={22} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">
                Data Transfer
              </h1>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-stone-600">
                Export IDP records for reporting. Google Form migration is a
                one-time Super Admin operation with validation before data is written.
              </p>
            </div>
          </div>
        </header>

        <div className="divide-y divide-stone-200">
          <section className="px-5 py-6 sm:px-6 lg:px-8 lg:py-8" aria-labelledby="export-title">
            <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
              <div>
                <h2 id="export-title" className="text-base font-bold text-stone-900 sm:text-lg">
                  Export IDP data
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
                  Download the records within your activity scope. CSV is suited
                  to further processing; XLSX includes a formatted data sheet and summary.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                {(["csv", "xlsx"] as const).map((format) => (
                  <button
                    key={format}
                    type="button"
                    onClick={() => void exportData(format)}
                    disabled={exporting !== null}
                    className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-60 ${
                      format === "xlsx"
                        ? "bg-brand-700 text-white hover:bg-brand-800"
                        : "border border-stone-300 bg-white text-stone-800 hover:bg-stone-50"
                    }`}
                  >
                    {exporting === format ? (
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Download aria-hidden="true" className="size-4" />
                    )}
                    {exporting === format ? "Preparing…" : `Download ${format.toUpperCase()}`}
                  </button>
                ))}
              </div>
            </div>
            {exportError ? (
              <p role="alert" className="mt-4 flex items-start gap-2 text-sm text-red-700">
                <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {exportError}
              </p>
            ) : null}
          </section>

          {isSuperAdmin ? (
            <section className="px-5 py-6 sm:px-6 lg:px-8 lg:py-8" aria-labelledby="migration-title">
              <div className="max-w-4xl">
                <div className="flex items-start gap-3">
                  <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-brand-700" />
                  <div>
                    <h2 id="migration-title" className="text-base font-bold text-stone-900 sm:text-lg">
                      Migrate Google Form responses
                    </h2>
                    <p className="mt-2 text-sm leading-6 text-stone-600">
                      Upload the original Google Forms response export. The preview
                      validates employees, activity values, duplicates, and every Google Drive evidence file.
                    </p>
                  </div>
                </div>

                <ol className="mt-5 grid gap-3 text-sm text-stone-700 sm:grid-cols-3">
                  <li className="rounded-xl bg-stone-50 px-4 py-3">
                    Export responses from Google Forms as CSV or XLSX.
                  </li>
                  <li className="rounded-xl bg-stone-50 px-4 py-3">
                    Share every evidence file with the IDP service account.
                  </li>
                  <li className="rounded-xl bg-stone-50 px-4 py-3">
                    Preview and resolve all invalid rows before migration.
                  </li>
                </ol>

                <div className="mt-6">
                  <label
                    htmlFor="migration-file"
                    className="relative flex cursor-pointer items-center gap-4 rounded-xl border border-dashed border-stone-300 bg-stone-50/70 p-4 transition-colors hover:border-brand-300 hover:bg-brand-50/40 focus-within:border-brand-600 focus-within:ring-3 focus-within:ring-brand-100 sm:p-5"
                  >
                    <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white text-brand-700 shadow-sm">
                      <UploadCloud aria-hidden="true" className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-stone-900">
                        {file ? file.name : "Choose Google Form response file"}
                      </span>
                      <span className="mt-1 block text-xs text-stone-500">
                        {file ? `${fileSize(file.size)} MB · Select another file` : "CSV or XLSX, maximum 15 MB"}
                      </span>
                    </span>
                    <span className="hidden text-sm font-semibold text-brand-700 sm:block">
                      Browse
                    </span>
                    <input
                      ref={inputRef}
                      id="migration-file"
                      type="file"
                      accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                      disabled={migrationState === "running"}
                      onChange={(event) => selectFile(event.target.files?.[0] ?? null)}
                      className="sr-only"
                    />
                  </label>
                  {fileError ? <p role="alert" className="mt-2 text-sm text-red-700">{fileError}</p> : null}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void previewMigration()}
                    disabled={!file || previewState === "loading" || migrationState === "running"}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800 transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {previewState === "loading" ? (
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                    ) : (
                      <FileSpreadsheet aria-hidden="true" className="size-4" />
                    )}
                    {previewState === "loading" ? "Checking file…" : preview ? "Run preview again" : "Preview migration"}
                  </button>
                  {file && previewState === "idle" ? (
                    <span className="text-xs text-stone-500">No data will be written during preview.</span>
                  ) : null}
                </div>

                {previewError ? (
                  <p role="alert" className="mt-4 flex items-start gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
                    <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    {previewError}
                  </p>
                ) : null}

                {preview ? (
                  <div className="mt-7 border-t border-stone-200 pt-6">
                    <h3 className="text-sm font-bold text-stone-900">Preview result</h3>
                    <dl className="mt-4 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-5">
                      {[
                        ["Total rows", preview.summary.totalRows],
                        ["Ready", preview.summary.validRows],
                        ["Invalid", preview.summary.invalidRows],
                        ["Already exists", preview.summary.existingRows],
                        ["Evidence files", preview.summary.documentCount],
                      ].map(([label, value]) => (
                        <div key={label} className="border-l border-stone-200 pl-3 first:border-l-0 first:pl-0 sm:first:border-l sm:first:pl-3">
                          <dt className="text-xs text-stone-500">{label}</dt>
                          <dd className="mt-1 text-xl font-bold tabular-nums text-stone-900">{value}</dd>
                        </div>
                      ))}
                    </dl>

                    {preview.issues.length > 0 ? (
                      <div className="mt-6 overflow-hidden rounded-xl border border-red-200">
                        <div className="flex items-center justify-between gap-3 bg-red-50 px-4 py-3">
                          <p className="text-sm font-semibold text-red-900">Rows requiring attention</p>
                          <span className="text-xs text-red-700">{preview.issueCount} issue{preview.issueCount === 1 ? "" : "s"}</span>
                        </div>
                        <div className="max-h-72 overflow-auto">
                          <table className="w-full min-w-[560px] text-left text-sm">
                            <thead className="sticky top-0 bg-white text-xs text-stone-500">
                              <tr>
                                <th className="px-4 py-3 font-semibold">Row</th>
                                <th className="px-4 py-3 font-semibold">Field</th>
                                <th className="px-4 py-3 font-semibold">Problem</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-100">
                              {preview.issues.map((issue, index) => (
                                <tr key={`${issue.row}-${issue.field}-${index}`}>
                                  <td className="px-4 py-3 tabular-nums text-stone-700">{issue.row}</td>
                                  <td className="px-4 py-3 font-medium capitalize text-stone-800">{issue.field}</td>
                                  <td className="px-4 py-3 text-stone-600">{issue.message}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-5 flex items-center gap-2 text-sm font-medium text-emerald-800">
                        <CheckCircle2 aria-hidden="true" className="size-4" />
                        All rows passed validation and are ready to migrate.
                      </p>
                    )}

                    <div className="mt-6 flex flex-col gap-4 rounded-xl bg-amber-50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                      <p className="max-w-2xl text-sm leading-6 text-amber-900">
                        Migration creates IDP entries and copies evidence files. It cannot be automatically undone.
                        {preview.summary.invalidRows > 0 ? " Resolve every invalid row and preview the corrected file first." : " Existing rows will be skipped safely."}
                      </p>
                      <button
                        type="button"
                        onClick={() => void runMigration()}
                        disabled={!migrationReady || migrationState === "running" || migrationState === "completed"}
                        className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {migrationState === "running" ? (
                          <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                        ) : (
                          <UploadCloud aria-hidden="true" className="size-4" />
                        )}
                        {migrationState === "running"
                          ? `Migrating ${percentage}%`
                          : migrationState === "error" && progress?.nextOffset
                            ? "Resume migration"
                            : migrationState === "completed"
                              ? "Migration complete"
                              : "Start migration"}
                      </button>
                    </div>
                  </div>
                ) : null}

                {progress ? (
                  <div
                    className="mt-5"
                    aria-live="polite"
                    aria-busy={migrationState === "running"}
                  >
                    <div className="flex items-center justify-between gap-4 text-xs text-stone-600">
                      <span>{progress.processedRows} of {progress.totalRows} rows processed</span>
                      <span className="font-semibold tabular-nums">{percentage}%</span>
                    </div>
                    <div
                      role="progressbar"
                      aria-label="Migration progress"
                      aria-valuemin={0}
                      aria-valuemax={progress.totalRows}
                      aria-valuenow={progress.processedRows}
                      aria-valuetext={`${progress.processedRows} of ${progress.totalRows} rows processed`}
                      className="mt-2 h-2 overflow-hidden rounded-full bg-stone-200"
                    >
                      <div
                        className="h-full rounded-full bg-brand-700 transition-[width] duration-200 motion-reduce:transition-none"
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                    <p className={`mt-3 flex items-start gap-2 text-sm ${migrationState === "completed" && progress.issues.length === 0 ? "text-emerald-800" : migrationState === "completed" || migrationState === "error" ? "text-red-700" : "text-stone-600"}`}>
                      {migrationState === "completed" && progress.issues.length === 0 ? (
                        <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      ) : migrationState === "completed" || migrationState === "error" ? (
                        <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                      ) : (
                        <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin motion-reduce:animate-none" />
                      )}
                      <span>
                        {migrationState === "completed"
                          ? progress.issues.length > 0
                            ? `Migration processed every row, but ${progress.issues.length} issue${progress.issues.length === 1 ? "" : "s"} remain. Preview the file again before retrying.`
                            : `Migration finished: ${progress.importedRows} imported and ${progress.skippedRows} skipped.`
                          : migrationState === "error"
                            ? migrationError
                            : `${progress.importedRows} imported · ${progress.skippedRows} skipped`}
                      </span>
                    </p>
                    {progress.issues.length > 0 ? (
                      <ul className="mt-3 space-y-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
                        {progress.issues.slice(0, 20).map((issue, index) => (
                          <li key={`${issue.row}-${issue.field}-${index}`}>
                            Row {issue.row}, {issue.field}: {issue.message}
                          </li>
                        ))}
                        {progress.issues.length > 20 ? (
                          <li>And {progress.issues.length - 20} more issues.</li>
                        ) : null}
                      </ul>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>
      </section>
    </div>
  );
}
