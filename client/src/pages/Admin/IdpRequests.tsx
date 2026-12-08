import {
  ArrowRight,
  Check,
  Eye,
  LoaderCircle,
  MessageSquareText,
  PencilLine,
  Trash2,
  X,
} from "lucide-react";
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
  proposedActivity: string | null;
  proposedDurationMinutes: number | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  expiresAt: string;
  createdAt: string;
  idpEntry: {
    category: IdpCategory;
    activity: string;
    durationMinutes: number;
  };
  originalEntry: {
    category: IdpCategory;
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
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

function durationLabel(minutes: number) {
  const formattedMinutes = new Intl.NumberFormat("id-ID").format(minutes);
  if (minutes < 60) return `${formattedMinutes} minutes`;
  return `${formattedMinutes} minutes (${new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 2,
  }).format(minutes / 60)} hours)`;
}

function requestTypeLabel(type: IdpRequestType) {
  return type === "edit" ? "Edit request" : "Delete request";
}

function statusClasses(status: IdpRequestStatus) {
  if (status === "approved") return "bg-emerald-50 text-emerald-800";
  if (status === "rejected") return "bg-red-50 text-red-700";
  return "bg-amber-50 text-amber-800";
}

function StatusBadge({ status }: { status: IdpRequestStatus }) {
  return (
    <span
      className={`inline-flex min-h-7 items-center rounded-full px-2.5 text-xs font-semibold capitalize ${statusClasses(status)}`}
    >
      {status}
    </span>
  );
}

function RecordPreview({
  title,
  category,
  activity,
  durationMinutes,
  tone = "neutral",
}: {
  title: string;
  category: IdpCategory;
  activity: string;
  durationMinutes: number;
  tone?: "neutral" | "proposed";
}) {
  return (
    <section
      className={`min-w-0 rounded-2xl border p-5 ${
        tone === "proposed"
          ? "border-brand-200 bg-brand-50/50"
          : "border-stone-200 bg-stone-50/70"
      }`}
    >
      <p className="text-xs font-bold uppercase tracking-[0.08em] text-stone-500">{title}</p>
      <dl className="mt-4 space-y-4 text-sm">
        <div>
          <dt className="text-xs font-medium text-stone-500">Category</dt>
          <dd className="mt-1 font-semibold text-stone-900">{categoryLabel(category)}</dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-stone-500">Activity</dt>
          <dd className="mt-1 whitespace-pre-wrap break-words leading-6 text-stone-800">
            {activity}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-medium text-stone-500">Duration</dt>
          <dd className="mt-1 font-medium text-stone-800">{durationLabel(durationMinutes)}</dd>
        </div>
      </dl>
    </section>
  );
}

function RequestReviewModal({
  request,
  note,
  submitting,
  onNoteChange,
  onClose,
  onReview,
}: {
  request: ReviewRequest;
  note: string;
  submitting: boolean;
  onNoteChange: (value: string) => void;
  onClose: () => void;
  onReview: (decision: "approved" | "rejected") => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const isPending = request.status === "pending";

  const onCloseRef = useRef(onClose);
  const submittingRef = useRef(submitting);
  useEffect(() => {
    onCloseRef.current = onClose;
    submittingRef.current = submitting;
  });

  // Focus Close once when the dialog opens. Re-running this on every render
  // pulled focus out of the message box after each keystroke.
  useEffect(() => {
    closeRef.current?.focus();
  }, [request.id]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submittingRef.current) onCloseRef.current();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="request-review-title"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close request details"
        onClick={() => {
          if (!submitting) onClose();
        }}
        className="absolute inset-0 cursor-default bg-brand-950/45"
      />

      <section className="relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-5 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={request.status} />
              <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full bg-brand-50 px-2.5 text-xs font-semibold text-brand-800">
                {request.type === "edit" ? (
                  <PencilLine aria-hidden="true" className="size-3.5" />
                ) : (
                  <Trash2 aria-hidden="true" className="size-3.5" />
                )}
                {requestTypeLabel(request.type)}
              </span>
            </div>
            <h2
              id="request-review-title"
              className="mt-3 text-xl font-bold text-brand-900"
            >
              Edit request details
            </h2>
            <p className="mt-1 text-sm text-stone-600">
              Review the current record and the requested change before making a
              decision.
            </p>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="rounded-lg p-2 text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-950 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-6">
          <section className="grid gap-4 rounded-xl border border-stone-200 p-4 text-sm sm:grid-cols-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-stone-500">Requester</p>
              <p className="mt-1 truncate font-semibold text-stone-900">
                {request.requesterName}
              </p>
              <p className="mt-0.5 truncate text-xs text-stone-500">
                {request.requesterEmail}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-stone-500">Submitted</p>
              <p className="mt-1 font-medium text-stone-800">
                {formatDate(request.createdAt)}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium text-stone-500">
                {isPending ? "Review deadline" : "Reviewed"}
              </p>
              <p className="mt-1 font-medium text-stone-800">
                {formatDate(
                  isPending
                    ? request.expiresAt
                    : (request.reviewedAt ?? request.expiresAt),
                )}
              </p>
            </div>
          </section>

          <div className="my-5 grid items-stretch gap-3 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
            <RecordPreview
              title="Before"
              category={request.originalEntry.category}
              activity={request.originalEntry.activity}
              durationMinutes={request.originalEntry.durationMinutes}
            />

            <div className="grid place-items-center text-brand-600">
              <ArrowRight
                aria-hidden="true"
                className="size-5 rotate-90 md:rotate-0"
              />
            </div>

            {request.type === "edit" &&
            request.proposedCategory &&
            request.proposedActivity &&
            request.proposedDurationMinutes ? (
              <RecordPreview
                title="After"
                category={request.proposedCategory}
                activity={request.proposedActivity}
                durationMinutes={request.proposedDurationMinutes}
                tone="proposed"
              />
            ) : (
              <section className="grid min-h-64 place-items-center rounded-2xl border border-red-200 bg-red-50/70 p-6 text-center">
                <div>
                  <span className="mx-auto grid size-11 place-items-center rounded-full bg-red-100 text-red-700">
                    <Trash2 aria-hidden="true" className="size-5" />
                  </span>
                  <p className="mt-4 font-semibold text-red-900">
                    Record will be deleted
                  </p>
                  <p className="mt-2 text-sm leading-6 text-red-700">
                    Approving this request permanently removes the IDP record
                    and its documents.
                  </p>
                </div>
              </section>
            )}
          </div>

          <section className="rounded-xl border border-stone-200 bg-white p-4">
            <label
              htmlFor={`review-message-${request.id}`}
              className="flex items-center gap-2 text-sm font-semibold text-stone-900"
            >
              <MessageSquareText
                aria-hidden="true"
                className="size-4 text-brand-700"
              />
              {isPending ? "Message to requester" : "Review message"}
            </label>
            {isPending ? (
              <>
                <textarea
                  id={`review-message-${request.id}`}
                  rows={4}
                  maxLength={1000}
                  value={note}
                  onChange={(event) => onNoteChange(event.target.value)}
                  disabled={submitting}
                  placeholder="Add context for your decision…"
                  className="mt-3 w-full resize-y rounded-xl border border-stone-300 px-3 py-2.5 text-sm leading-6 text-stone-900 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:bg-stone-100"
                />
                <div className="mt-2 flex items-center justify-between gap-3 text-xs text-stone-500">
                  <p>Optional for approval, required for rejection.</p>
                  <p className="tabular-nums">{note.length}/1000</p>
                </div>
              </>
            ) : (
              <p className="mt-3 whitespace-pre-wrap rounded-xl bg-stone-50 px-4 py-3 text-sm leading-6 text-stone-700">
                {request.reviewNote || "No review message was provided."}
              </p>
            )}
          </section>
        </div>

        <footer className="flex flex-col-reverse gap-2 border-t border-stone-200 bg-stone-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-11 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-50"
          >
            Close
          </button>
          {isPending ? (
            <>
              <button
                type="button"
                disabled={submitting || !note.trim()}
                onClick={() => onReview("rejected")}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {submitting ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : (
                  <X aria-hidden="true" className="size-4" />
                )}
                Reject
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => onReview("approved")}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : (
                  <Check aria-hidden="true" className="size-4" />
                )}
                Approve
              </button>
            </>
          ) : null}
        </footer>
      </section>
    </div>
  );
}

export default function IdpRequests() {
  const [status, setStatus] = useState<IdpRequestStatus>("pending");
  const [requests, setRequests] = useState<ReviewRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<ReviewRequest | null>(null);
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
        toast.error(
          error instanceof Error
            ? error.message
            : "Could not load Edit requests.",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status]);

  function openRequest(request: ReviewRequest) {
    setSelected(request);
    setNote(request.reviewNote ?? "");
  }

  function closeRequest() {
    if (submitting) return;
    setSelected(null);
    setNote("");
  }

  async function review(decision: "approved" | "rejected") {
    if (!selected || submitting) return;
    if (decision === "rejected" && !note.trim()) {
      toast.error("Enter a message before rejecting this request.");
      return;
    }
    setSubmitting(true);
    const toastId = toast.loading(
      decision === "approved" ? "Approving request…" : "Rejecting request…",
    );
    try {
      const keyId = `${selected.id}:${decision}`;
      const idempotencyKey = reviewKeysRef.current.get(keyId) ?? crypto.randomUUID();
      reviewKeysRef.current.set(keyId, idempotencyKey);
      await apiRequest(`/api/admin/idp-requests/${selected.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ decision, note: note.trim() || undefined }),
      });
      setRequests((current) => current.filter((request) => request.id !== selected.id));
      setSelected(null);
      setNote("");
      toast.success(`Request ${decision}.`, { id: toastId });
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not review this request.",
        { id: toastId },
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-stone-950">IDP change requests</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-stone-600">
            Review edit and delete requests from staff in your unit. Pending requests are automatically rejected after three days.
          </p>
        </div>
        <div
          className="flex rounded-xl border border-stone-200 bg-white p-1"
          aria-label="Request status filter"
        >
          {filters.map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => {
                setLoading(true);
                setStatus(filter.value);
                setSelected(null);
                setNote("");
              }}
              className={`min-h-9 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 ${
                status === filter.value
                  ? "bg-brand-700 text-white"
                  : "text-stone-600 hover:bg-stone-100 hover:text-stone-950"
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white">
        <table className="w-full min-w-[900px] border-separate border-spacing-0">
          <thead>
            <tr>
              {["Requester", "Request", "Current activity", "Submitted", "Status", "Action"].map(
                (column) => (
                  <th
                    key={column}
                    className="border-b border-brand-100 bg-brand-50 px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900 first:rounded-tl-2xl last:rounded-tr-2xl"
                  >
                    {column}
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={6} className="px-5 py-24 text-center text-sm text-stone-600">
                  <LoaderCircle className="mx-auto mb-3 size-5 animate-spin text-brand-700" />
                  Loading requests…
                </td>
              </tr>
            ) : requests.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-24 text-center text-sm text-stone-600">
                  No {status} requests.
                </td>
              </tr>
            ) : (
              requests.map((request) => (
                <tr key={request.id} className="group align-middle transition-colors hover:bg-stone-50/70">
                  <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                    <p className="text-sm font-semibold text-stone-900">{request.requesterName}</p>
                    <p className="mt-1 text-xs text-stone-500">{request.requesterEmail}</p>
                  </td>
                  <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                    <span className={`inline-flex min-h-8 items-center gap-2 rounded-full px-3 text-xs font-semibold ${
                      request.type === "edit"
                        ? "bg-sky-50 text-sky-800"
                        : "bg-red-50 text-red-700"
                    }`}>
                      {request.type === "edit" ? (
                        <PencilLine aria-hidden="true" className="size-3.5" />
                      ) : (
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      )}
                      {requestTypeLabel(request.type)}
                    </span>
                  </td>
                  <td className="max-w-sm border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                    <p className="text-sm font-medium text-stone-900">
                      {categoryLabel(request.idpEntry.category)}
                    </p>
                    <p className="mt-1 line-clamp-1 text-sm text-stone-600">{request.idpEntry.activity}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      {durationLabel(request.idpEntry.durationMinutes)}
                    </p>
                  </td>
                  <td className="whitespace-nowrap border-b border-stone-100 px-5 py-4 text-sm text-stone-700 group-last:border-b-0">
                    {formatDate(request.createdAt)}
                  </td>
                  <td className="border-b border-stone-100 px-5 py-4 group-last:border-b-0">
                    <StatusBadge status={request.status} />
                    <p className="mt-1.5 whitespace-nowrap text-xs text-stone-500">
                      {request.status === "pending"
                        ? `Due ${formatDate(request.expiresAt)}`
                        : request.reviewedAt
                          ? formatDate(request.reviewedAt)
                          : "Review completed"}
                    </p>
                  </td>
                  <td className="w-24 border-b border-stone-100 px-5 py-4 text-center group-last:border-b-0">
                    <button
                      type="button"
                      onClick={() => openRequest(request)}
                      aria-label={`${request.status === "pending" ? "Review" : "View"} request from ${request.requesterName}`}
                      title={request.status === "pending" ? "Review request" : "View request"}
                      className="inline-grid size-10 place-items-center rounded-xl border border-brand-200 bg-white text-brand-700 transition-colors hover:bg-brand-50 hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                    >
                      <Eye aria-hidden="true" className="size-4" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {selected ? (
        <RequestReviewModal
          request={selected}
          note={note}
          submitting={submitting}
          onNoteChange={setNote}
          onClose={closeRequest}
          onReview={(decision) => void review(decision)}
        />
      ) : null}
    </div>
  );
}
