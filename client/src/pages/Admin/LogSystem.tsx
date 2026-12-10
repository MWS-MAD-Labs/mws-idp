import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  ClipboardList,
  ChevronDown,
  ChevronUp,
  LoaderCircle,
  RefreshCcw,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { apiRequest } from "../../lib/api";
import { categoryLabel, type IdpCategory } from "../../lib/idp";

type AuditAction =
  | "LOGIN"
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "UPLOAD_DOCUMENT"
  | "DELETE_DOCUMENT"
  | "DOWNLOAD_DOCUMENT"
  | "VIEW_STAFF_ACTIVITIES"
  | "REQUEST_EDIT"
  | "REQUEST_DELETE"
  | "APPROVE_EDIT"
  | "APPROVE_DELETE"
  | "REJECT_EDIT"
  | "REJECT_DELETE"
  | "EXPIRE_EDIT"
  | "EXPIRE_DELETE"
  | "EXPORT_ANALYTICS";

type AuditLog = {
  id: string;
  actorPersonId: string;
  subjectPersonId: string;
  idpEntryId: string | null;
  action: AuditAction;
  category: IdpCategory | null;
  durationMinutes: number | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

type AuditResponse = {
  data: AuditLog[];
  paging: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

const PAGE_SIZE = 25;

const actionLabels: Record<AuditAction, string> = {
  LOGIN: "Login",
  CREATE: "Created IDP entry",
  UPDATE: "Updated IDP entry",
  DELETE: "Deleted IDP entry",
  UPLOAD_DOCUMENT: "Uploaded document",
  DELETE_DOCUMENT: "Deleted document",
  DOWNLOAD_DOCUMENT: "Opened document",
  VIEW_STAFF_ACTIVITIES: "Viewed staff activity",
  REQUEST_EDIT: "Requested IDP edit",
  REQUEST_DELETE: "Requested IDP deletion",
  APPROVE_EDIT: "Approved IDP edit",
  APPROVE_DELETE: "Approved IDP deletion",
  REJECT_EDIT: "Rejected IDP edit",
  REJECT_DELETE: "Rejected IDP deletion",
  EXPIRE_EDIT: "Edit request expired",
  EXPIRE_DELETE: "Delete request expired",
  EXPORT_ANALYTICS: "Downloaded analytics",
};

const summaryMetadataKeys = new Set([
  "actorEmail",
  "actorName",
  "actorRole",
  "subjectEmail",
  "subjectName",
  "subjectUnit",
]);

function metadataText(log: AuditLog, key: string) {
  const value = log.metadata?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function personLabel(log: AuditLog, subject = false) {
  const email = metadataText(log, subject ? "subjectEmail" : "actorEmail");
  const name = metadataText(log, subject ? "subjectName" : "actorName");
  const personId = subject ? log.subjectPersonId : log.actorPersonId;
  return {
    primary: name ?? email ?? personId,
    secondary: name && email ? email : null,
    personId,
  };
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

function durationLabel(minutes: number) {
  const formattedMinutes = new Intl.NumberFormat("id-ID").format(minutes);
  if (minutes < 60) return `${formattedMinutes} min`;
  const hours = minutes / 60;
  const formattedHours = new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 2,
  }).format(hours);
  return `${formattedMinutes} min (${formattedHours} hr)`;
}

function detailLabel(log: AuditLog) {
  const parts: string[] = [];
  if (log.category) parts.push(categoryLabel(log.category));
  if (log.durationMinutes !== null) parts.push(durationLabel(log.durationMinutes));
  const unit = metadataText(log, "subjectUnit");
  if (unit) parts.push(unit);
  const role = metadataText(log, "actorRole");
  if (log.action === "LOGIN" && role) parts.push(role.replaceAll("_", " "));
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function actionTone(action: AuditAction) {
  if (action.startsWith("REJECT") || action.startsWith("EXPIRE")) {
    return "bg-amber-50 text-amber-800";
  }
  if (action.includes("DELETE")) return "bg-red-50 text-red-700";
  if (action.startsWith("APPROVE") || action === "CREATE") {
    return "bg-emerald-50 text-emerald-800";
  }
  if (action.includes("DOCUMENT")) return "bg-sky-50 text-sky-800";
  return "bg-brand-50 text-brand-800";
}

function actorRoleLabel(log: AuditLog) {
  if (log.actorPersonId === "system") return "System";
  return metadataText(log, "actorRole")?.replaceAll("_", " ").toLowerCase() ?? "User";
}

function metadataLabel(key: string) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replace(/^./, (letter) => letter.toUpperCase());
}

function metadataValue(key: string, value: unknown) {
  if (/(password|secret|token|authorization|cookie)/i.test(key)) return "••••••";
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={`Copy ${label}`}
      title={copied ? "Copied" : `Copy ${label}`}
      className="shrink-0 rounded-md p-1.5 text-stone-400 transition-colors hover:bg-stone-100 hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
    >
      {copied ? (
        <Check aria-hidden="true" className="size-3.5" />
      ) : (
        <Clipboard aria-hidden="true" className="size-3.5" />
      )}
    </button>
  );
}

function ActionBadge({ action }: { action: AuditAction }) {
  return (
    <span
      className={`inline-flex min-h-8 items-center rounded-full px-3 text-xs font-semibold ${actionTone(action)}`}
    >
      {actionLabels[action] ?? action}
    </span>
  );
}

function PersonDetail({ log, subject = false }: { log: AuditLog; subject?: boolean }) {
  const person = personLabel(log, subject);
  return (
    <div className="min-w-0">
      <p className="truncate font-semibold text-stone-900">{person.primary}</p>
      {person.secondary ? (
        <p className="mt-0.5 truncate text-xs text-stone-500">{person.secondary}</p>
      ) : null}
      <span className="mt-1 flex items-center gap-1 text-xs text-stone-500">
        <span className="break-all font-mono">{person.personId}</span>
        <CopyValue
          label={subject ? "target person ID" : "actor person ID"}
          value={person.personId}
        />
      </span>
    </div>
  );
}

function SystemLogDetail({ log, onClose }: { log: AuditLog; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const metadataEntries = Object.entries(log.metadata ?? {}).filter(
    ([key]) => !summaryMetadataKeys.has(key),
  );

  useEffect(() => {
    closeRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-log-detail-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close log details"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-brand-950/40"
      />
      <aside className="relative flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-5 sm:px-6">
          <div className="min-w-0">
            <ActionBadge action={log.action} />
            <h2 id="system-log-detail-title" className="mt-3 text-lg font-bold text-brand-900">
              Log details
            </h2>
            <p className="mt-1 text-sm text-stone-500">{dateLabel(log.createdAt)}</p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-2 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>

        <div className="flex-1 space-y-7 overflow-y-auto px-5 py-6 sm:px-6">
          <section aria-labelledby="people-heading">
            <h3 id="people-heading" className="text-sm font-bold text-stone-900">
              People
            </h3>
            <dl className="mt-3 grid gap-4 rounded-xl border border-stone-200 bg-stone-50/60 p-4 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="mb-2 text-xs font-semibold uppercase tracking-[0.06em] text-stone-500">
                  Actor
                </dt>
                <dd><PersonDetail log={log} /></dd>
              </div>
              <div className="min-w-0">
                <dt className="mb-2 text-xs font-semibold uppercase tracking-[0.06em] text-stone-500">
                  Target
                </dt>
                <dd><PersonDetail log={log} subject /></dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="context-heading">
            <h3 id="context-heading" className="text-sm font-bold text-stone-900">
              Context
            </h3>
            <dl className="mt-3 grid grid-cols-[120px_minmax(0,1fr)] gap-x-4 gap-y-4 text-sm">
              <dt className="text-stone-500">Actor role</dt>
              <dd className="font-medium capitalize text-stone-800">
                {actorRoleLabel(log)}
              </dd>
              <dt className="text-stone-500">Category</dt>
              <dd className="font-medium text-stone-800">
                {log.category ? categoryLabel(log.category) : "—"}
              </dd>
              <dt className="text-stone-500">Duration</dt>
              <dd className="font-medium text-stone-800">
                {log.durationMinutes === null ? "—" : durationLabel(log.durationMinutes)}
              </dd>
              <dt className="text-stone-500">Target unit</dt>
              <dd className="font-medium text-stone-800">
                {metadataText(log, "subjectUnit") ?? "—"}
              </dd>
              <dt className="text-stone-500">IDP entry ID</dt>
              <dd className="flex min-w-0 items-start gap-1">
                {log.idpEntryId ? (
                  <>
                    <span className="break-all font-mono text-xs text-stone-800">
                      {log.idpEntryId}
                    </span>
                    <CopyValue label="IDP entry ID" value={log.idpEntryId} />
                  </>
                ) : (
                  <span className="text-stone-500">—</span>
                )}
              </dd>
              <dt className="text-stone-500">Log ID</dt>
              <dd className="flex min-w-0 items-start gap-1">
                <span className="break-all font-mono text-xs text-stone-800">{log.id}</span>
                <CopyValue label="log ID" value={log.id} />
              </dd>
            </dl>
          </section>

          <section aria-labelledby="metadata-heading">
            <h3 id="metadata-heading" className="text-sm font-bold text-stone-900">
              Recorded details
            </h3>
            {metadataEntries.length > 0 ? (
              <dl className="mt-3 divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200">
                {metadataEntries.map(([key, value]) => (
                  <div
                    key={key}
                    className="grid gap-1 px-4 py-3 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4"
                  >
                    <dt className="text-xs font-semibold text-stone-500">{metadataLabel(key)}</dt>
                    <dd className="min-w-0 whitespace-pre-wrap break-words font-mono text-xs leading-5 text-stone-800">
                      {metadataValue(key, value)}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-3 rounded-xl border border-dashed border-stone-300 px-4 py-5 text-sm text-stone-500">
                No additional metadata was recorded for this event.
              </p>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}

export default function LogSystem() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState<AuditAction | "">("");
  const [actionFocused, setActionFocused] = useState(false);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const [result, setResult] = useState<AuditResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (action) query.set("action", action);
    void apiRequest<AuditResponse>(`/api/admin/audit-logs?${query.toString()}`, {
      signal: controller.signal,
    })
      .then((data) => {
        setResult(data);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setErrorMessage(error instanceof Error ? error.message : "Could not load system logs.");
        setState("error");
      });
    return () => controller.abort();
  }, [action, attempt, page]);

  function changeAction(value: AuditAction | "") {
    setAction(value);
    setPage(1);
    setSelected(null);
    setState("loading");
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <header className="border-b border-stone-200 px-5 py-5 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <ClipboardList aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">
                  System Logs
                </h1>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-600">
                  Login history, IDP changes, document access, and administrative access to staff activity.
                </p>
              </div>
            </div>
            <span className="inline-flex min-h-9 w-fit items-center gap-2 rounded-full bg-emerald-50 px-3 text-xs font-semibold text-emerald-800">
              <ShieldCheck aria-hidden="true" className="size-4" />
              Audit enabled
            </span>
          </div>
        </header>

        <div className="flex flex-col gap-3 border-b border-stone-200 bg-stone-50/70 px-5 py-4 sm:flex-row sm:items-end sm:justify-between sm:px-6 lg:px-8">
          <label className="block w-full max-w-xs text-xs font-semibold text-stone-600">
            Activity type
            <span className="relative mt-1.5 block">
            <select
              value={action}
              onFocus={() => setActionFocused(true)}
              onBlur={() => setActionFocused(false)}
              onChange={(event) => { setActionFocused(false); changeAction(event.target.value as AuditAction | ""); }}
              className="min-h-11 w-full appearance-none rounded-xl border border-stone-300 bg-white px-3 pr-10 text-sm font-medium text-stone-800 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100"
            >
              <option value="">All activities</option>
              {Object.entries(actionLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            {actionFocused ? <ChevronUp aria-hidden="true" size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" /> : <ChevronDown aria-hidden="true" size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" />}
            </span>
          </label>
          <div className="flex items-center gap-3">
            {result ? (
              <p className="text-sm text-stone-600">
                {result.paging.total} {result.paging.total === 1 ? "record" : "records"}
              </p>
            ) : null}
            {action ? (
              <button
                type="button"
                onClick={() => changeAction("")}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-300 bg-white px-3 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <RotateCcw aria-hidden="true" className="size-4" />
                Reset filter
              </button>
            ) : null}
          </div>
        </div>

        {state === "loading" ? (
          <div className="grid min-h-[420px] place-items-center text-sm text-stone-600" aria-live="polite">
            <span>
              <LoaderCircle aria-hidden="true" className="mx-auto mb-3 size-5 animate-spin text-brand-700" />
              Loading system logs…
            </span>
          </div>
        ) : state === "error" ? (
          <div className="grid min-h-[420px] place-items-center px-6 text-center">
            <div className="max-w-md">
              <h2 className="font-semibold text-stone-950">Could not load system logs</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">{errorMessage}</p>
              <button
                type="button"
                onClick={() => {
                  setState("loading");
                  setAttempt((value) => value + 1);
                }}
                className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <RefreshCcw aria-hidden="true" className="size-4" />
                Try again
              </button>
            </div>
          </div>
        ) : result && result.data.length > 0 ? (
          <>
            <div className="max-h-[68vh] overflow-auto">
              <table className="w-full min-w-[1040px] border-collapse">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-brand-50">
                    {["Time", "Actor", "System activity", "Target", "Details"].map((column) => (
                      <th
                        key={column}
                        scope="col"
                        className="border-b border-brand-100 px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900"
                      >
                        {column}
                      </th>
                    ))}
                    <th scope="col" className="w-12 border-b border-brand-100 px-3 py-4">
                      <span className="sr-only">Open details</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((log) => {
                    const actor = personLabel(log);
                    const subject = personLabel(log, true);
                    return (
                      <tr
                        key={log.id}
                        tabIndex={0}
                        className="cursor-pointer align-top transition-colors hover:bg-stone-50/70 focus:bg-brand-50/60 focus:outline-none"
                        onClick={() => setSelected(log)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            setSelected(log);
                          }
                        }}
                      >
                        <td className="whitespace-nowrap border-b border-stone-100 px-5 py-4 text-sm text-stone-700">
                          {dateLabel(log.createdAt)}
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4">
                          <p className="max-w-[240px] truncate text-sm font-semibold text-stone-900">{actor.primary}</p>
                          <p className="mt-1 text-xs capitalize text-stone-500">
                            {actorRoleLabel(log)}
                          </p>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4">
                          <ActionBadge action={log.action} />
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4">
                          <p className="max-w-[240px] truncate text-sm font-medium text-stone-800">{subject.primary}</p>
                          {subject.secondary ? (
                            <p className="mt-1 max-w-[240px] truncate text-xs text-stone-500">{subject.secondary}</p>
                          ) : null}
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-600">
                          {detailLabel(log)}
                        </td>
                        <td className="border-b border-stone-100 px-3 py-4 text-right">
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelected(log);
                            }}
                            aria-label="View log details"
                            className="rounded-lg p-2 text-stone-400 transition-colors hover:bg-white hover:text-brand-700 focus-visible:outline-2 focus-visible:outline-brand-700"
                          >
                            <ChevronRight aria-hidden="true" className="size-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className="flex flex-col gap-3 border-t border-stone-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
              <p className="text-sm text-stone-600">
                Page {result.paging.page} of {Math.max(result.paging.totalPages, 1)}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setState("loading");
                    setPage((value) => Math.max(1, value - 1));
                  }}
                  disabled={page <= 1}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setState("loading");
                    setPage((value) => value + 1);
                  }}
                  disabled={page >= result.paging.totalPages}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  Next
                  <ChevronRight aria-hidden="true" className="size-4" />
                </button>
              </div>
            </footer>
          </>
        ) : (
          <div className="grid min-h-[420px] place-items-center px-6 text-center">
            <div className="max-w-md">
              <ClipboardList aria-hidden="true" className="mx-auto size-7 text-brand-700" />
              <h2 className="mt-4 font-semibold text-stone-950">No system logs found</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                {action
                  ? "Try a different activity type or reset the filter."
                  : "Records will appear when users sign in or perform IDP actions."}
              </p>
            </div>
          </div>
        )}
      </section>

      {selected ? <SystemLogDetail log={selected} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}
