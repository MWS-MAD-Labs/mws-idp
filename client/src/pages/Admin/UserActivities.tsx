import {
  Activity,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  LoaderCircle,
  RefreshCcw,
  ShieldCheck,
  UsersRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { apiRequest } from "../../lib/api";
import { categoryLabel, type IdpCategory } from "../../lib/idp";

type StaffEmployee = {
  person_id: string;
  employee_id: string;
  full_name: string;
  email: string;
  unit: string;
  job_position: string;
};

type StaffActivity = {
  id: string;
  category: IdpCategory;
  activity: string;
  durationMinutes: number;
  documents: [];
  documentsHidden: true;
  createdAt: string;
  updatedAt: string;
};

type StaffActivitiesResponse = {
  employee: StaffEmployee;
  data: StaffActivity[];
  paging: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

const PAGE_SIZE = 20;

function durationLabel(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return `${hours.toFixed(hours % 1 === 0 ? 0 : 1)} hr`;
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(value));
}

export default function UserActivities() {
  const { id } = useParams();
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<StaffActivitiesResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">(
    id ? "loading" : "ready",
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const query = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    void apiRequest<StaffActivitiesResponse>(
      `/api/admin/staff/${encodeURIComponent(id)}/activities?${query.toString()}`,
      { signal: controller.signal },
    )
      .then((data) => {
        setResult(data);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Could not load staff activity.",
        );
        setState("error");
      });
    return () => controller.abort();
  }, [attempt, id, page]);

  if (!id) {
    return (
      <div className="grid h-full min-h-[420px] place-items-center p-6 text-center">
        <div className="max-w-md">
          <span className="mx-auto grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <UsersRound aria-hidden="true" className="size-6" />
          </span>
          <h1 className="mt-5 text-xl font-bold tracking-[-0.02em] text-brand-900">
            Select a staff member
          </h1>
          <p className="mt-2 text-sm leading-6 text-stone-600">
            Open the staff directory and select View for the staff member whose
            IDP activity you want to review.
          </p>
          <Link
            to="/staff"
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Open staff directory
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <header className="border-b border-stone-200 px-5 py-5 sm:px-6 lg:px-8">
          <Link
            to="/staff"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Staff directory
          </Link>
          <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <Activity aria-hidden="true" className="size-5" />
              </span>
              <div className="min-w-0">
                <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">
                  {result?.employee.full_name ?? "Staff activity"}
                </h1>
                {result ? (
                  <p className="mt-1 text-sm leading-6 text-stone-600">
                    {result.employee.email} · {result.employee.unit || "Unit not specified"} ·{" "}
                    {result.employee.job_position || "Position not specified"}
                  </p>
                ) : null}
              </div>
            </div>
            <div className="flex max-w-sm items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-sm leading-5 text-amber-900">
              <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              Photos and supporting documents are hidden to protect staff privacy.
            </div>
          </div>
        </header>

        {state === "loading" ? (
          <div className="grid min-h-[360px] place-items-center px-6 text-center text-sm text-stone-600" aria-live="polite">
            <span>
              <LoaderCircle aria-hidden="true" className="mx-auto mb-3 size-5 animate-spin text-brand-700" />
              Loading staff activity…
            </span>
          </div>
        ) : state === "error" ? (
          <div className="grid min-h-[360px] place-items-center px-6 text-center">
            <div className="max-w-md">
              <h2 className="font-semibold text-stone-950">Could not load staff activity</h2>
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
              <table className="w-full min-w-[880px] border-collapse">
                <thead>
                  <tr className="bg-brand-50">
                    {["Date", "Development area", "Activity", "Duration", "Supporting documents"].map((column) => (
                      <th key={column} scope="col" className="border-b border-brand-100 px-5 py-4 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900">
                        {column}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((entry) => (
                    <tr key={entry.id} className="align-top hover:bg-stone-50/70">
                      <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-700">{dateLabel(entry.createdAt)}</td>
                      <td className="border-b border-stone-100 px-5 py-4 text-sm font-semibold text-stone-900">{categoryLabel(entry.category)}</td>
                      <td className="max-w-xl whitespace-pre-wrap border-b border-stone-100 px-5 py-4 text-sm leading-6 text-stone-800">{entry.activity}</td>
                      <td className="border-b border-stone-100 px-5 py-4 text-sm font-medium tabular-nums text-stone-800">{durationLabel(entry.durationMinutes)}</td>
                      <td className="border-b border-stone-100 px-5 py-4">
                        <span className="inline-flex items-center gap-2 text-sm font-medium text-stone-500">
                          <EyeOff aria-hidden="true" className="size-4" />
                          Hidden
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <footer className="flex flex-col gap-3 border-t border-stone-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
              <p className="text-sm text-stone-600">
                {result.paging.total} {result.paging.total === 1 ? "activity" : "activities"} · page {result.paging.page} of {Math.max(result.paging.totalPages, 1)}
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
          <div className="grid min-h-[360px] place-items-center px-6 text-center">
            <div className="max-w-md">
              <Activity aria-hidden="true" className="mx-auto size-7 text-brand-700" />
              <h2 className="mt-4 font-semibold text-stone-950">No IDP activity yet</h2>
              <p className="mt-2 text-sm leading-6 text-stone-600">This staff member has not recorded any development activity.</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
