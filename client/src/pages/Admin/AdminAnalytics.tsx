import {
  AlertCircle,
  ChartNoAxesCombined,
  ChevronDown,
  ChevronUp,
  Download,
  LoaderCircle,
  RefreshCcw,
  Target,
  UsersRound,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  CollapsibleTrendChart,
  ContributionChart,
  TargetAchievementChart,
  type CategoryFilter,
} from "../../components/analytics/AnalyticsCharts";
import { PeriodFilter } from "../../components/dashboard/PeriodFilter";
import {
  formatAnalyticsPercent,
  type AdminAnalyticsData,
} from "../../lib/admin-analytics";
import { apiRequest, apiUrl } from "../../lib/api";
import type { DashboardPeriod } from "../../lib/dashboard";
import { categoryLabel } from "../../lib/idp";

type LoadState = "loading" | "ready" | "error";
type StaffSort = "most" | "least";

function formatNumber(value: number) {
  return new Intl.NumberFormat("id-ID").format(value);
}

export default function AdminAnalytics({ mentor = false }: { mentor?: boolean }) {
  const [period, setPeriod] = useState<DashboardPeriod>("yearly");
  const [selectedValue, setSelectedValue] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [data, setData] = useState<AdminAnalyticsData | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [staffSort, setStaffSort] = useState<StaffSort>("most");
  const [downloading, setDownloading] = useState<"pdf" | "xlsx" | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const [unitSelectFocused, setUnitSelectFocused] = useState(false);
  const [sortSelectFocused, setSortSelectFocused] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ period });
    if (selectedValue) query.set("value", selectedValue);
    if (selectedUnitId) query.set("unitId", selectedUnitId);
    void apiRequest<{ data: AdminAnalyticsData }>(
      `/api/admin/${mentor ? "mentor-analytics" : "analytics"}?${query.toString()}`,
      { signal: controller.signal },
    )
      .then(({ data: result }) => {
        setData(result);
        if (!selectedValue) setSelectedValue(result.period.value);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setState("error");
      });
    return () => controller.abort();
  }, [attempt, mentor, period, selectedUnitId, selectedValue]);

  async function download(format: "pdf" | "xlsx") {
    if (!data) return;
    setDownloading(format);
    setDownloadError("");
    const query = new URLSearchParams({ period, value: data.period.value, format });
    if (!mentor && selectedUnitId) query.set("unitId", selectedUnitId);
    try {
      const response = await fetch(
        apiUrl(`/api/admin/${mentor ? "mentor-analytics" : "analytics"}/export?${query.toString()}`),
        { credentials: "include", signal: AbortSignal.timeout(120_000) },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(payload?.error?.message || "The file could not be generated.");
      }
      const disposition = response.headers.get("Content-Disposition") ?? "";
      const name = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? `analytics.${format}`;
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      setDownloadError(error instanceof Error && error.message ? error.message : "The file could not be generated.");
    } finally {
      setDownloading(null);
    }
  }

  function changePeriod(nextPeriod: DashboardPeriod) {
    if (nextPeriod === period || !data) return;
    setState("loading");
    setCategory("all");
    setPeriod(nextPeriod);
    setSelectedValue(data.periods.current[nextPeriod]);
  }

  function changePeriodValue(nextValue: string) {
    setState("loading");
    setCategory("all");
    setSelectedValue(nextValue);
  }

  function changeUnit(nextUnitId: string) {
    setState("loading");
    setCategory("all");
    setSelectedUnitId(nextUnitId);
  }

  const rankedStaff = useMemo(
    () =>
      data
        ? [...data.staff].sort(
            (left, right) =>
              (staffSort === "most"
                ? right.achievementRate - left.achievementRate
                : left.achievementRate - right.achievementRate) ||
              left.name.localeCompare(right.name),
          )
        : [],
    [data, staffSort],
  );

  const units = useMemo(() => {
    if (!data) return [];
    const byUnit = new Map<
      string,
      { unit: string; staff: number; active: number; achievementTotal: number }
    >();
    for (const person of data.staff) {
      const current = byUnit.get(person.unitId) ?? {
        unit: person.unit,
        staff: 0,
        active: 0,
        achievementTotal: 0,
      };
      const categoryData = category === "all" ? null : person.categories[category];
      current.staff += 1;
      current.achievementTotal += categoryData?.achievementRate ?? person.achievementRate;
      if ((categoryData?.entries ?? person.entries) > 0) current.active += 1;
      byUnit.set(person.unitId, current);
    }
    return [...byUnit.values()].sort(
      (left, right) =>
        right.achievementTotal / Math.max(1, right.staff) -
          left.achievementTotal / Math.max(1, left.staff) ||
        left.unit.localeCompare(right.unit),
    );
  }, [category, data]);

  const showUnitParticipation = units.length > 1;
  const isInitialLoading = state === "loading" && !data;

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="rounded-2xl border border-stone-200 bg-white" aria-busy={state === "loading"}>
        <header className="flex flex-col gap-4 border-b border-stone-200 px-5 py-5 sm:flex-row sm:items-start sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <ChartNoAxesCombined aria-hidden="true" size={22} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">{mentor ? "Mentoring Analytics" : "Staff Analytics"}</h1>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-stone-600">
                Percentage-based performance overview for {data?.scope.allUnits ? "all accessible units" : data?.scope.label ?? "your staff scope"}.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
            <div className="flex gap-2">
              {(["pdf", "xlsx"] as const).map((format) => (
                <button key={format} type="button" onClick={() => void download(format)} disabled={!data || state === "loading" || downloading !== null} className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-800 transition hover:border-brand-300 hover:bg-brand-50 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none">
                  {downloading === format ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Download aria-hidden="true" className="size-4" />}
                  {downloading === format ? "Preparing…" : format === "pdf" ? "PDF" : "Excel"}
                </button>
              ))}
            </div>
            {downloadError ? <p role="alert" className="max-w-xs text-xs text-red-700 sm:text-right">{downloadError}</p> : null}
          </div>
        </header>

        <PeriodFilter period={period} value={selectedValue} periods={data?.periods ?? null} disabled={state === "loading"} onPeriodChange={changePeriod} onValueChange={changePeriodValue} />

        {data?.scope.canFilterUnits ? (
          <div className="flex border-b border-stone-200 px-5 py-4 sm:justify-end sm:px-6 lg:px-8">
            <label className="grid w-full min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 text-sm font-medium text-stone-700 sm:flex sm:w-auto">
              <span className="shrink-0">Unit</span>
              <span className="relative min-w-0 flex-1 sm:min-w-72">
                <select value={selectedUnitId} disabled={state === "loading"} onFocus={() => setUnitSelectFocused(true)} onBlur={() => setUnitSelectFocused(false)} onChange={(event) => { setUnitSelectFocused(false); changeUnit(event.target.value); }} className="min-h-11 w-full appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-10 text-base text-stone-900 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-wait disabled:bg-stone-50">
                  <option value="">All units</option>
                  {data.scope.units.map((unit) => <option key={unit.id} value={unit.id}>{unit.label}</option>)}
                </select>
                {unitSelectFocused ? <ChevronUp aria-hidden="true" size={16} strokeWidth={1.8} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" /> : <ChevronDown aria-hidden="true" size={16} strokeWidth={1.8} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" />}
              </span>
            </label>
          </div>
        ) : null}

        {state === "error" ? (
          <div className="grid place-items-center px-6 py-20 text-center">
            <AlertCircle aria-hidden="true" className="size-8 text-red-600" />
            <h2 className="mt-4 text-base font-semibold text-stone-950">Analytics could not be loaded</h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-stone-600">Check the Central directory and database connection, then try again.</p>
            <button type="button" onClick={() => { setState("loading"); setAttempt((value) => value + 1); }} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
              <RefreshCcw aria-hidden="true" className="size-4" />Try again
            </button>
          </div>
        ) : isInitialLoading ? (
          <div className="animate-pulse px-5 py-8 sm:px-6 lg:px-8" aria-label="Loading staff analytics">
            <div className="h-20 rounded-xl bg-stone-100" />
            <div className="mt-8 grid gap-6 xl:grid-cols-2"><div className="h-80 rounded-xl bg-stone-100" /><div className="h-80 rounded-xl bg-stone-100" /></div>
          </div>
        ) : data ? (
          <div className={state === "loading" ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <div className="grid sm:grid-cols-3">
              {[
                ["Staff in scope", formatNumber(data.summary.totalStaff), <UsersRound key="staff" className="size-4" />],
                ["Participation", formatAnalyticsPercent(data.summary.participationRate), <UsersRound key="participation" className="size-4" />],
                ["Overall achievement", formatAnalyticsPercent(data.summary.targetAchievementRate), <Target key="target" className="size-4" />],
              ].map(([label, value, icon]) => (
                <div key={String(label)} className="border-b border-stone-200 px-5 py-5 sm:border-r sm:last:border-r-0 sm:px-6">
                  <div className="flex items-center gap-2 text-stone-500">{icon}<span className="text-xs font-medium">{label}</span></div>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-stone-950">{value}</p>
                </div>
              ))}
            </div>

            {data.summary.totalEntries === 0 ? <div className="border-b border-stone-200 bg-stone-50 px-5 py-4 text-sm text-stone-600 sm:px-6 lg:px-8">No submissions were recorded in this period. Achievement and contribution remain at 0%.</div> : null}

            <div className="grid border-b border-stone-200 xl:grid-cols-2 xl:divide-x xl:divide-stone-200">
              <section className="px-5 py-7 sm:px-6 lg:px-8" aria-labelledby="category-contribution-title">
                <div className="mb-6"><h2 id="category-contribution-title" className="text-base font-bold text-stone-950">Category contribution</h2><p className="mt-1 text-sm text-stone-500">Share of submitted development time by category.</p></div>
                <ContributionChart data={data} selected={category} onSelect={setCategory} />
              </section>
              <section className="border-t border-stone-200 px-5 py-7 sm:px-6 lg:px-8 xl:border-t-0" aria-labelledby="target-achievement-title">
                <div className="mb-6"><h2 id="target-achievement-title" className="text-base font-bold text-stone-950">Target Achievements</h2><p className="mt-1 text-sm text-stone-500">Overall and category progress against period-adjusted targets for every staff member in scope.</p></div>
                <TargetAchievementChart data={data} />
              </section>
            </div>

            <section className="min-w-0 border-b border-stone-200 px-5 py-7 sm:px-6 lg:px-8">
              <CollapsibleTrendChart data={data} description="Submitted hours over time. Select a point to inspect its activity." />
            </section>

            <div className={showUnitParticipation ? "grid xl:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)] xl:divide-x xl:divide-stone-200" : ""}>
              {showUnitParticipation ? (
                <section className="self-start px-5 py-7 sm:px-6 xl:sticky xl:top-4 lg:px-8" aria-labelledby="unit-performance-title">
                  <div className="mb-5 flex items-end justify-between gap-4"><div><h2 id="unit-performance-title" className="text-base font-bold text-stone-950">Unit performance</h2><p className="mt-1 text-sm text-stone-500">{category === "all" ? "All categories" : categoryLabel(category)} · percentage overview</p></div><span className="shrink-0 text-xs text-stone-500">{units.length} units</span></div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[520px] text-left text-sm">
                      <thead className="border-y border-stone-200 bg-stone-50 text-xs text-stone-500"><tr><th className="px-3 py-3 font-semibold">Unit</th><th className="px-3 py-3 font-semibold">Participation</th><th className="px-3 py-3 text-right font-semibold">Target achievement</th></tr></thead>
                      <tbody className="divide-y divide-stone-100">
                        {units.map((unit) => {
                          const participationRate = unit.staff > 0 ? (unit.active / unit.staff) * 100 : 0;
                          const achievementRate = unit.staff > 0 ? unit.achievementTotal / unit.staff : 0;
                          return <tr key={unit.unit}><td className="px-3 py-3 font-semibold text-stone-900">{unit.unit}</td><td className="px-3 py-3 tabular-nums text-stone-700">{formatAnalyticsPercent(participationRate)}</td><td className="px-3 py-3 text-right font-bold tabular-nums text-brand-900">{formatAnalyticsPercent(achievementRate)}</td></tr>;
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : null}

              <section className={`self-start border-t border-stone-200 px-5 py-7 sm:px-6 lg:px-8 ${showUnitParticipation ? "xl:border-t-0" : ""}`} aria-labelledby="top-staff-title">
                <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                  <div><h2 id="top-staff-title" className="text-base font-bold text-stone-950">Top staff</h2><p className="mt-1 text-sm text-stone-500">Open a staff member to review their detailed analytics.</p></div>
                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                    <span className="shrink-0 text-xs text-stone-500">{rankedStaff.length} staff</span>
                    <label><span className="sr-only">Sort target achievement</span><span className="relative block"><select value={staffSort} onFocus={() => setSortSelectFocused(true)} onBlur={() => setSortSelectFocused(false)} onChange={(event) => { setSortSelectFocused(false); setStaffSort(event.target.value as StaffSort); }} className="min-h-11 appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-9 text-sm font-medium text-stone-800 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100"><option value="most">Highest first</option><option value="least">Lowest first</option></select>{sortSelectFocused ? <ChevronUp aria-hidden="true" size={15} strokeWidth={1.8} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" /> : <ChevronDown aria-hidden="true" size={15} strokeWidth={1.8} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" />}</span></label>
                  </div>
                </div>
                 <ol className="divide-y divide-stone-100">
                  {rankedStaff.map((staff, index) => (
                    <li key={staff.personId}>
                      <Link to={`/staff/activities/${encodeURIComponent(staff.personId)}`} className="group grid min-h-16 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
                        <span className="text-sm font-bold tabular-nums text-stone-400">{index + 1}</span>
                        <span className="min-w-0"><span className="block truncate text-sm font-semibold text-stone-900 underline-offset-4 group-hover:underline">{staff.name}</span><span className="mt-0.5 block truncate text-xs text-stone-500">{staff.unit}</span></span>
                        <span className="text-right text-sm font-bold tabular-nums text-brand-900">{formatAnalyticsPercent(staff.achievementRate)}</span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
