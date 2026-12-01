import { Check, LoaderCircle, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { apiRequest } from "../../lib/api";
import {
  categoryLabel,
  type IdpCategory,
  type IdpRequestStatus,
  type IdpRequestType,
} from "../../lib/idp";

type ReviewRequest = {
  id: string;
  idpEntryId: string;
  requesterName: string;
  requesterEmail: string;
  type: IdpRequestType;
  status: IdpRequestStatus;
  proposedCategory: IdpCategory | null;
  proposedAcademicYearName: string | null;
  proposedActivity: string | null;
  proposedDurationMinutes: number | null;
  reviewNote: string | null;
  expiresAt: string;
  createdAt: string;
  idpEntry: {
    category: IdpCategory;
    academicYearName: string | null;
    activity: string;
    durationMinutes: number;
  };
};

const filters: Array<{ value: IdpRequestStatus; label: string }> = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function IdpRequests() {
  const [status, setStatus] = useState<IdpRequestStatus>("pending");
  const [requests, setRequests] = useState<ReviewRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const reviewKeysRef = useRef(new Map<string, string>());

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ data: ReviewRequest[] }>(
      `/api/admin/idp-requests?status=${status}&pageSize=100`,
      { signal: controller.signal },
    )
      .then((result) => setRequests(result.data))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        toast.error(error instanceof Error ? error.message : "Could not load IDP requests.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status]);

  async function review(decision: "approved" | "rejected") {
    if (!reviewingId || submitting) return;
    if (decision === "rejected" && !note.trim()) {
      toast.error("Enter a reason before rejecting this request.");
      return;
    }
    setSubmitting(true);
    const toastId = toast.loading(
      decision === "approved" ? "Approving request…" : "Rejecting request…",
    );
    try {
      const keyId = `${reviewingId}:${decision}`;
      const idempotencyKey =
        reviewKeysRef.current.get(keyId) ?? crypto.randomUUID();
      reviewKeysRef.current.set(keyId, idempotencyKey);
      await apiRequest(`/api/admin/idp-requests/${reviewingId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ decision, note: note.trim() || undefined }),
      });
      setRequests((current) => current.filter((request) => request.id !== reviewingId));
      setReviewingId(null);
      setNote("");
      toast.success(`Request ${decision}.`, { id: toastId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not review this request.", { id: toastId });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-950">IDP change requests</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-600">Review edit and delete requests from staff in your unit. Pending requests are automatically rejected after three days.</p>
        </div>
        <div className="flex rounded-xl border border-stone-200 bg-white p-1" aria-label="Request status filter">
          {filters.map((filter) => (
            <button key={filter.value} type="button" onClick={() => { setLoading(true); setStatus(filter.value); setReviewingId(null); setNote(""); }} className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${status === filter.value ? "bg-brand-700 text-white" : "text-stone-600 hover:bg-stone-100 hover:text-stone-950"}`}>
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
        <table className="w-full min-w-[1050px] border-separate border-spacing-0">
          <thead>
            <tr>
              {['Requester', 'Request', 'Current record', 'Proposed change', 'Deadline', 'Review'].map((column) => (
                <th key={column} className="border-b border-brand-100 bg-brand-50 px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900 first:rounded-tl-2xl last:rounded-tr-2xl">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="px-5 py-24 text-center text-sm text-stone-600"><LoaderCircle className="mx-auto mb-3 size-5 animate-spin text-brand-700" />Loading requests…</td></tr>
            ) : requests.length === 0 ? (
              <tr><td colSpan={6} className="px-5 py-24 text-center text-sm text-stone-600">No {status} requests.</td></tr>
            ) : requests.map((request) => (
              <tr key={request.id} className="align-top group">
                <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0"><p className="text-sm font-medium text-stone-900">{request.requesterName}</p><p className="mt-1 text-xs text-stone-500">{request.requesterEmail}</p></td>
                <td className="border-b border-stone-100 px-5 py-4 text-sm capitalize text-stone-700 group-last:border-b-0">{request.type}</td>
                <td className="max-w-xs border-b border-stone-100 px-5 py-4 text-sm leading-6 text-stone-700 group-last:border-b-0"><p className="font-medium text-stone-900">{categoryLabel(request.idpEntry.category)} · {request.idpEntry.academicYearName ?? "No academic year"}</p><p className="line-clamp-2">{request.idpEntry.activity}</p><p className="text-xs text-stone-500">{request.idpEntry.durationMinutes} minutes</p></td>
                <td className="max-w-xs border-b border-stone-100 px-5 py-4 text-sm leading-6 text-stone-700 group-last:border-b-0">{request.type === "delete" ? <span className="font-medium text-red-700">Permanently delete this record</span> : <><p className="font-medium text-stone-900">{request.proposedCategory ? categoryLabel(request.proposedCategory) : "—"} · {request.proposedAcademicYearName ?? "—"}</p><p className="line-clamp-2">{request.proposedActivity}</p><p className="text-xs text-stone-500">{request.proposedDurationMinutes} minutes</p></>}</td>
                <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-700 group-last:border-b-0"><span className="tabular-nums">{formatDate(request.expiresAt)}</span></td>
                <td className="w-72 border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                  {status !== "pending" ? <p className="text-sm leading-6 text-stone-600">{request.reviewNote || `Request ${status}.`}</p> : reviewingId === request.id ? (
                    <div className="space-y-3">
                      <label htmlFor={`review-note-${request.id}`} className="block text-xs font-semibold text-stone-700">Review note <span className="font-normal text-stone-500">(required to reject)</span></label>
                      <textarea id={`review-note-${request.id}`} rows={3} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} disabled={submitting} className="w-full resize-y rounded-xl border border-stone-300 px-3 py-2 text-sm text-stone-900 outline-none focus:border-brand-600 focus:ring-3 focus:ring-brand-100" />
                      <div className="flex flex-wrap gap-2">
                        <button type="button" disabled={submitting} onClick={() => void review("approved")} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"><Check className="size-4" />Approve</button>
                        <button type="button" disabled={submitting || !note.trim()} onClick={() => void review("rejected")} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-red-700 px-3 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"><X className="size-4" />Reject</button>
                      </div>
                    </div>
                  ) : <button type="button" onClick={() => { setReviewingId(request.id); setNote(""); }} className="min-h-10 rounded-xl border border-brand-200 px-4 text-sm font-semibold text-brand-800 transition-colors hover:bg-brand-50">Review request</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
