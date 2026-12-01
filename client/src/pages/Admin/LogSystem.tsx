import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LoaderCircle,
  RefreshCcw,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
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
  | "EXPIRE_DELETE";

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
};

function metadataText(log: AuditLog, key: string) {
  const value = log.metadata?.[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function personLabel(log: AuditLog, subject = false) {
  const email = metadataText(log, subject ? "subjectEmail" : "actorEmail");
  const name = subject ? metadataText(log, "subjectName") : null;
  return {
    primary: name ?? email ?? (subject ? log.subjectPersonId : log.actorPersonId),
    secondary: name && email ? email : null,
  };
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

function detailLabel(log: AuditLog) {
  const parts: string[] = [];
  if (log.category) parts.push(categoryLabel(log.category));
  if (log.durationMinutes !== null) parts.push(`${log.durationMinutes} min`);
  const unit = metadataText(log, "subjectUnit");
  if (unit) parts.push(unit);
  const role = metadataText(log, "actorRole");
  if (log.action === "LOGIN" && role) parts.push(role.replaceAll("_", " "));
  return parts.length > 0 ? parts.join(" · ") : "—";
}

export default function LogSystem() {
  const [page, setPage] = useState(1);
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
  }, [attempt, page]);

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
                <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">System Logs</h1>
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
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] border-collapse">
                <thead>
                  <tr className="bg-brand-50">
                    {["Time", "Actor", "System activity", "Target", "Details"].map((column) => (
                      <th key={column} scope="col" className="border-b border-brand-100 px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((log) => {
                    const actor = personLabel(log);
                    const subject = personLabel(log, true);
                    return (
                      <tr key={log.id} className="align-top hover:bg-stone-50/70">
                        <td className="whitespace-nowrap border-b border-stone-100 px-5 py-4 text-sm text-stone-700">{dateLabel(log.createdAt)}</td>
                        <td className="border-b border-stone-100 px-5 py-4">
                          <p className="max-w-[240px] truncate text-sm font-semibold text-stone-900">{actor.primary}</p>
                          <p className="mt-1 text-xs text-stone-500">{metadataText(log, "actorRole")?.replaceAll("_", " ") ?? "User"}</p>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4">
                          <span className="inline-flex min-h-8 items-center rounded-full bg-brand-50 px-3 text-xs font-semibold text-brand-800">{actionLabels[log.action] ?? log.action}</span>
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4">
                          <p className="max-w-[240px] truncate text-sm font-medium text-stone-800">{subject.primary}</p>
                          {subject.secondary ? <p className="mt-1 max-w-[240px] truncate text-xs text-stone-500">{subject.secondary}</p> : null}
                        </td>
                        <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-600">{detailLabel(log)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <footer className="flex flex-col gap-3 border-t border-stone-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
              <p className="text-sm text-stone-600">
                {result.paging.total} {result.paging.total === 1 ? "record" : "records"} · page {result.paging.page} of {Math.max(result.paging.totalPages, 1)}
              </p>
              <div className="flex gap-2">
                <button type="button" onClick={() => { setState("loading"); setPage((value) => Math.max(1, value - 1)); }} disabled={page <= 1} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45">
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  Previous
                </button>
                <button type="button" onClick={() => { setState("loading"); setPage((value) => value + 1); }} disabled={page >= result.paging.totalPages} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-45">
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
              <h2 className="mt-4 font-semibold text-stone-950">No system logs yet</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">Records will appear when users sign in or perform IDP actions.</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
