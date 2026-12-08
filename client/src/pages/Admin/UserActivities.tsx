import {
  Activity,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  LoaderCircle,
  RefreshCcw,
  UsersRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  CollapsibleTrendChart,
  ContributionChart,
  TargetAchievementChart,
} from "../../components/analytics/AnalyticsCharts";
import { PeriodFilter } from "../../components/dashboard/PeriodFilter";
import SupportingDocumentPreviewModal from "../../components/ui/SupportingDocumentPreviewModal";
import type { AdminAnalyticsData } from "../../lib/admin-analytics";
import { apiRequest, apiUrl } from "../../lib/api";
import { useAuth } from "../../contexts/auth";
import { hasPermission } from "../../lib/access-control";
import type { DashboardPeriod } from "../../lib/dashboard";
import {
  categoryLabel,
  fileSize,
  type IdpCategory,
  type IdpDocument,
} from "../../lib/idp";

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
  documents: IdpDocument[];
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
  const auth = useAuth();
  const mentorOnly =
    auth.status === "authenticated" &&
    !hasPermission(auth.session.permissions, "staff.read");
  const backTo = mentorOnly ? "/mentees" : "/staff";
  const backLabel = mentorOnly ? "Mentored staff" : "Staff directory";
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<StaffActivitiesResponse | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">(
    id ? "loading" : "ready",
  );
  const [errorMessage, setErrorMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [analyticsPeriod, setAnalyticsPeriod] =
    useState<DashboardPeriod>("yearly");
  const [analyticsValue, setAnalyticsValue] = useState("");
  const [analytics, setAnalytics] = useState<AdminAnalyticsData | null>(null);
  const [analyticsState, setAnalyticsState] =
    useState<"loading" | "ready" | "error">(id ? "loading" : "ready");
  const [previewDocument, setPreviewDocument] = useState<IdpDocument | null>(null);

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

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ period: analyticsPeriod });
    if (analyticsValue) query.set("value", analyticsValue);
    void apiRequest<{ data: AdminAnalyticsData }>(
      `/api/admin/staff/${encodeURIComponent(id)}/analytics?${query.toString()}`,
      { signal: controller.signal },
    )
      .then(({ data }) => {
        setAnalytics(data);
        if (!analyticsValue) setAnalyticsValue(data.period.value);
        setAnalyticsState("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setAnalyticsState("error");
      });
    return () => controller.abort();
  }, [analyticsPeriod, analyticsValue, attempt, id]);

  function changeAnalyticsPeriod(nextPeriod: DashboardPeriod) {
    if (nextPeriod === analyticsPeriod || !analytics) return;
    setAnalyticsState("loading");
    setAnalyticsPeriod(nextPeriod);
    setAnalyticsValue(analytics.periods.current[nextPeriod]);
  }

  function changeAnalyticsValue(nextValue: string) {
    setAnalyticsState("loading");
    setAnalyticsValue(nextValue);
  }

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
            to={backTo}
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Open {backLabel.toLowerCase()}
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
            to={backTo}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {backLabel}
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
          </div>
        </header>

        <section className="border-b border-stone-200" aria-labelledby="staff-analytics-title">
          <div className="px-5 pt-6 sm:px-6 lg:px-8">
            <h2 id="staff-analytics-title" className="text-base font-bold text-stone-950">Staff analytics</h2>
            <p className="mt-1 text-sm text-stone-500">Individual contribution, target achievement, and submitted hours for the selected period.</p>
          </div>
          <PeriodFilter
            period={analyticsPeriod}
            value={analyticsValue}
            periods={analytics?.periods ?? null}
            disabled={analyticsState === "loading"}
            onPeriodChange={changeAnalyticsPeriod}
            onValueChange={changeAnalyticsValue}
          />
          {analyticsState === "error" ? (
            <div className="px-5 pb-7 text-sm text-red-700 sm:px-6 lg:px-8">Individual analytics could not be loaded. Try refreshing this page.</div>
          ) : analyticsState === "loading" && !analytics ? (
            <div className="grid min-h-48 place-items-center px-6 text-sm text-stone-600" aria-live="polite">
              <span><LoaderCircle aria-hidden="true" className="mx-auto mb-3 size-5 animate-spin text-brand-700" />Loading individual analytics…</span>
            </div>
          ) : analytics ? (
            <div className={analyticsState === "loading" ? "grid opacity-60 transition-opacity xl:grid-cols-2" : "grid transition-opacity xl:grid-cols-2"}>
              <section className="px-5 py-7 sm:px-6 lg:px-8" aria-labelledby="staff-target-title">
                <div className="mb-6"><h3 id="staff-target-title" className="font-bold text-stone-950">Target Achievements</h3><p className="mt-1 text-sm text-stone-500">Progress against this staff member's period-adjusted targets.</p></div>
                <TargetAchievementChart data={analytics} />
              </section>
              <section className="border-t border-stone-200 px-5 py-7 sm:px-6 lg:px-8 xl:border-l xl:border-t-0" aria-labelledby="staff-contribution-title">
                <div className="mb-6"><h3 id="staff-contribution-title" className="font-bold text-stone-950">Category contribution</h3><p className="mt-1 text-sm text-stone-500">Percentage share of submitted development time.</p></div>
                <ContributionChart data={analytics} />
              </section>
              <section className="min-w-0 border-t border-stone-200 px-5 py-7 sm:px-6 lg:px-8 xl:col-span-2">
                <CollapsibleTrendChart data={analytics} description="Submitted hours over time. Open to inspect each period point." />
              </section>
            </div>
          ) : null}
        </section>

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
                        {entry.documents.length > 0 ? (
                          <ul className="space-y-2" aria-label={`Supporting documents for ${entry.activity}`}>
                            {entry.documents.map((document) => (
                              <li key={document.id}>
                                <button type="button" onClick={() => setPreviewDocument(document)} className="inline-flex max-w-64 items-center gap-2 text-left text-sm font-semibold text-brand-700 underline-offset-4 hover:text-brand-900 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
                                  {document.mimeType === "application/pdf" ? <FileText aria-hidden="true" className="size-4 shrink-0" /> : <Download aria-hidden="true" className="size-4 shrink-0" />}
                                  <span className="truncate">{document.originalName}</span>
                                  <span className="shrink-0 text-xs font-normal text-stone-500">{fileSize(document.sizeBytes)}</span>
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : <span className="text-sm text-stone-500">None</span>}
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
      <SupportingDocumentPreviewModal
        isOpen={previewDocument !== null}
        fileUrl={previewDocument ? apiUrl(previewDocument.downloadUrl) : ""}
        fileName={previewDocument?.originalName ?? ""}
        fileType={previewDocument?.mimeType ?? ""}
        fileSize={previewDocument?.sizeBytes}
        onClose={() => setPreviewDocument(null)}
      />
    </div>
  );
}
