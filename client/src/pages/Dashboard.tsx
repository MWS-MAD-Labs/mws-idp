import {
  FilePlus2,
  ListChecks,
  LoaderCircle,
  RefreshCcw,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PeriodFilter } from "../components/dashboard/PeriodFilter";
import { RadarChart } from "../components/dashboard/RadarChart";
import { SummaryTable } from "../components/dashboard/SummaryTable";
import { apiRequest } from "../lib/api";
import {
  type DashboardData,
  type DashboardPeriod,
  type DashboardPeriods,
} from "../lib/dashboard";

type LoadState = "loading" | "ready" | "error";

const emptyPeriodCopy: Record<DashboardPeriod, string> = {
  weekly: "this week",
  monthly: "this month",
  semester: "this semester",
  yearly: "this academic year",
};

export default function Dashboard() {
  const [period, setPeriod] = useState<DashboardPeriod>("yearly");
  const [selectedValue, setSelectedValue] = useState("");
  const [periods, setPeriods] = useState<DashboardPeriods | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<{ data: DashboardPeriods }>(
      "/api/dashboard/periods?scope=me",
      { signal: controller.signal },
    )
      .then(({ data: available }) => {
        setPeriods(available);
        setSelectedValue(available.current[period]);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState("error");
      });
    return () => controller.abort();
  }, [attempt, period]);

  useEffect(() => {
    if (!selectedValue) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ period, value: selectedValue });
    void apiRequest<{ data: DashboardData }>(
      `/api/dashboard/me?${query.toString()}`,
      { signal: controller.signal },
    )
      .then(({ data: dashboard }) => {
        setData(dashboard);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState("error");
      });
    return () => controller.abort();
  }, [period, selectedValue, attempt]);

  function changePeriod(nextPeriod: DashboardPeriod) {
    if (nextPeriod === period || !periods) return;
    setState("loading");
    setPeriod(nextPeriod);
    setSelectedValue(periods.current[nextPeriod]);
  }

  function changeValue(value: string) {
    setState("loading");
    setSelectedValue(value);
  }

  function retry() {
    setState("loading");
    setData(null);
    setPeriods(null);
    setSelectedValue("");
    setAttempt((value) => value + 1);
  }

  const totalSubmissions = data
    ? Object.values(data.summary).reduce(
        (total, item) => total + item.submissions,
        0,
      )
    : 0;
  const isLoading = state === "loading";

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
        <header className="flex flex-col gap-4 border-b border-stone-200 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">
              My IDP Self Learning Report
            </h1>
            <p className="mt-1 text-sm text-stone-500">
              {data?.period.label ??
                "Review your progress against each learning target."}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link
              to="/history"
              className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
            >
              <ListChecks aria-hidden="true" className="size-4 shrink-0" />
              Activity log
            </Link>

            <Link
              to="/history/input"
              className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-brand-700 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
            >
              <FilePlus2 aria-hidden="true" className="size-4 shrink-0" />
              Add IDP
            </Link>
          </div>
        </header>

        <PeriodFilter
          period={period}
          value={selectedValue}
          periods={periods}
          disabled={isLoading}
          onPeriodChange={changePeriod}
          onValueChange={changeValue}
        />

        {state === "error" ? (
          <div className="grid place-items-center px-6 py-20 text-center sm:py-24">
            <div className="max-w-md">
              <h2 className="text-base font-semibold text-stone-950">
                Dashboard could not be loaded
              </h2>
              <p className="mt-2 text-sm leading-6 text-stone-500">
                Check the database connection, then try loading the report
                again.
              </p>
              <button
                type="button"
                onClick={retry}
                className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                <RefreshCcw aria-hidden="true" className="size-4" />
                Try again
              </button>
            </div>
          </div>
        ) : isLoading || !data ? (
          <div
            className="grid min-h-96 place-items-center px-6 py-20"
            aria-live="polite"
          >
            <span className="flex items-center gap-3 text-sm text-stone-600">
              <LoaderCircle
                aria-hidden="true"
                className="size-5 animate-spin text-brand-700"
              />
              Loading your learning report…
            </span>
          </div>
        ) : totalSubmissions === 0 ? (
          <div className="grid place-items-center px-6 py-20 text-center sm:py-24">
            <div className="max-w-md">
              <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                <FilePlus2 aria-hidden="true" size={23} strokeWidth={1.7} />
              </span>
              <h2 className="mt-4 text-base font-semibold text-stone-950">
                No submissions yet {emptyPeriodCopy[period]}
              </h2>
              <p className="mt-2 text-sm leading-6 text-stone-500">
                Add an IDP activity to start tracking progress for this period.
              </p>
              <Link
                to="/history/input"
                className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-700 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
              >
                Add IDP activity
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid xl:grid-cols-[minmax(320px,0.8fr)_minmax(0,1.5fr)]">
            <RadarChart data={data} />
            <SummaryTable data={data} />
          </div>
        )}
      </section>
    </div>
  );
}
