import {
  Eye,
  FilePlus2,
  FileText,
  LoaderCircle,
  Pencil,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import { useAuth } from "../contexts/auth";
import { apiRequest } from "../lib/api";
import { categoryLabel, type IdpEntry } from "../lib/idp";

type IdpListResponse = {
  data: IdpEntry[];
  paging: { total: number };
};

const columns = [
  "Date",
  "Name",
  "Development area",
  "Activity",
  "Duration",
  "Supporting documents",
  "Request status",
  "Actions",
];

const requestStatusClass = {
  pending: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-900",
  rejected: "bg-red-100 text-red-900",
} as const;

function requestLabel(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export default function IdpTable() {
  const { session } = useAuth();
  const [entries, setEntries] = useState<IdpEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [requestingDeleteId, setRequestingDeleteId] = useState<string | null>(
    null,
  );
  const deleteKeysRef = useRef(new Map<string, string>());

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<IdpListResponse>("/api/idp?pageSize=100", {
      signal: controller.signal,
    })
      .then((result) => {
        setEntries(result.data);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        const message = error instanceof Error ? error.message : "Could not load IDP entries.";
        setLoadError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function requestDelete(entry: IdpEntry) {
    if (
      !window.confirm(
        `Request deletion of “${entry.activity}”? It will remain available until the request is approved.`,
      )
    )
      return;
    setRequestingDeleteId(entry.id);
    const toastId = toast.loading("Submitting delete request…");
    try {
      const idempotencyKey =
        deleteKeysRef.current.get(entry.id) ?? crypto.randomUUID();
      deleteKeysRef.current.set(entry.id, idempotencyKey);
      const result = await apiRequest<{
        data: NonNullable<IdpEntry["latestRequest"]>;
      }>(`/api/idp/${entry.id}/delete-request`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
      });
      setEntries((current) =>
        current.map((item) =>
          item.id === entry.id ? { ...item, latestRequest: result.data } : item,
        ),
      );
      toast.success("Delete request submitted for review.", { id: toastId });
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Could not submit the delete request.",
        {
          id: toastId,
        },
      );
    } finally {
      setRequestingDeleteId(null);
    }
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col p-4 sm:p-6 lg:p-8">
      <section className="mb-4 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white p-4 sm:px-5" aria-labelledby="idp-history-title">
        <div>
          <h1 id="idp-history-title" className="text-lg font-bold text-brand-900">IDP History</h1>
          <p className="mt-1 text-sm text-stone-500">Review your submitted development activities.</p>
        </div>
        <Link
          to="/history/input"
          className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
        >
          <FilePlus2 aria-hidden="true" className="size-4 shrink-0" />
          Add IDP
        </Link>
      </section>
      <div className="min-h-0 w-full flex-1 overflow-auto rounded-2xl">
        <table className="w-full min-w-[1120px] border-separate border-spacing-0 rounded-2xl border border-stone-200 bg-white">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column}
                className="border-b border-brand-100 bg-brand-50 px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900 first:rounded-tl-2xl last:rounded-tr-2xl"
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td
                colSpan={8}
                className="px-5 py-24 text-center text-sm text-stone-600"
              >
                <LoaderCircle className="mx-auto mb-3 size-5 animate-spin text-brand-700" />
                Loading IDP entries…
              </td>
            </tr>
          ) : loadError ? (
            <tr>
              <td colSpan={8} className="px-5 py-20 text-center text-sm text-stone-600">
                <p className="font-semibold text-stone-900">Could not load IDP entries.</p>
                <p className="mt-1">Check your connection and try again.</p>
                <button type="button" onClick={() => window.location.reload()} className="mt-4 inline-flex min-h-10 items-center rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">Try again</button>
              </td>
            </tr>
          ) : entries.length === 0 ? (
            <tr>
              <td
                colSpan={8}
                className="px-5 py-24 text-center text-sm text-stone-600"
              >
                <FileText className="mx-auto mb-3 size-6 text-brand-700" />
                No development activities yet.
              </td>
            </tr>
          ) : (
            entries.map((entry) => (
              <tr key={entry.id} className="group">
                <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-600 group-last:border-b-0">
                  {formatDate(entry.createdAt)}
                </td>
                <td className="border-b border-stone-100 px-5 py-4 text-sm font-medium text-stone-900 group-last:border-b-0">
                  {session?.full_name ?? "User"}
                </td>
                <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-700 group-last:border-b-0">
                  {categoryLabel(entry.category)}
                </td>
                <td className="max-w-xs border-b border-stone-100 px-5 py-4 text-sm text-stone-700 group-last:border-b-0">
                  <span className="line-clamp-2">{entry.activity}</span>
                </td>
                <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-700 group-last:border-b-0">
                  {entry.durationMinutes >= 60
                    ? `${(entry.durationMinutes / 60).toFixed(1).replace(".0", "")} hr`
                    : `${entry.durationMinutes} min`}
                </td>
                <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-700 group-last:border-b-0">
                  {entry.documents.length > 0
                    ? `${entry.documents.length} ${entry.documents.length === 1 ? "document" : "documents"}`
                    : "None"}
                </td>
                <td className="border-b border-stone-100 px-5 py-4 text-sm group-last:border-b-0">
                  {entry.latestRequest ? (
                    <span
                      className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${requestStatusClass[entry.latestRequest.status]}`}
                      title={entry.latestRequest.reviewNote ?? undefined}
                    >
                      {requestLabel(entry.latestRequest.type)} · {requestLabel(entry.latestRequest.status)}
                    </span>
                  ) : (
                    <span className="text-stone-500">No request</span>
                  )}
                </td>
                <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                  <div className="flex items-center gap-1">
                    <Link
                      to={`/history/input/${entry.id}`}
                      aria-label={`View ${entry.activity}`}
                      title="View activity"
                      className="rounded-lg p-2 text-brand-700 transition-colors hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                    >
                      <Eye className="size-4" />
                    </Link>
                    <Link
                      to={`/history/input/${entry.id}/edit`}
                      aria-label={`Request edit for ${entry.activity}`}
                      title={entry.latestRequest?.status === "pending" ? "Edit unavailable while request is pending" : "Request edit"}
                      aria-disabled={entry.latestRequest?.status === "pending"}
                      onClick={(event) => {
                        if (entry.latestRequest?.status === "pending")
                          event.preventDefault();
                      }}
                      className={`rounded-lg p-2 text-brand-700 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${entry.latestRequest?.status === "pending" ? "pointer-events-none opacity-40" : "hover:bg-brand-50 hover:text-brand-900"}`}
                    >
                      <Pencil className="size-4" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => void requestDelete(entry)}
                      disabled={
                        requestingDeleteId === entry.id ||
                        entry.latestRequest?.status === "pending"
                      }
                      aria-label={`Request deletion of ${entry.activity}`}
                      title={entry.latestRequest?.status === "pending" ? "Delete unavailable while request is pending" : "Request deletion"}
                      className="rounded-lg p-2 text-red-700 transition-colors hover:bg-red-50 hover:text-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {requestingDeleteId === entry.id ? (
                        <LoaderCircle className="size-4 animate-spin" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </button>
                  </div>
                </td>
              </tr>
            ))
          )}
        </tbody>
        </table>
      </div>
    </div>
  );
}
