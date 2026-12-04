import {
  AlertCircle,
  ChartNoAxesCombined,
  ChevronDown,
  Clock3,
  ListChecks,
  RefreshCcw,
  UsersRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { PeriodFilter } from "../../components/dashboard/PeriodFilter";
import type {
  AdminAnalyticsData,
  AnalyticsStaff,
} from "../../lib/admin-analytics";
import { apiRequest } from "../../lib/api";
import {
  categoryColors,
  type DashboardPeriod,
} from "../../lib/dashboard";
import {
  categoryLabel,
  type IdpCategory,
} from "../../lib/idp";

type LoadState = "loading" | "ready" | "error";
type ChartMetric = "duration" | "entries";
type CategoryFilter = IdpCategory | "all";
type StaffSort = "most" | "least";

function formatNumber(value: number, maximumFractionDigits = 0) {
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits }).format(value);
}

function formatHours(minutes: number) {
  return `${formatNumber(minutes / 60, 1)} hr`;
}

function metricValue(
  staff: AnalyticsStaff,
  category: CategoryFilter,
  metric: ChartMetric,
) {
  if (category === "all") {
    return metric === "duration" ? staff.durationMinutes : staff.entries;
  }
  return metric === "duration"
    ? staff.categories[category].durationMinutes
    : staff.categories[category].entries;
}

function DonutChart({
  data,
  metric,
  selected,
  onSelect,
}: {
  data: AdminAnalyticsData;
  metric: ChartMetric;
  selected: CategoryFilter;
  onSelect: (category: CategoryFilter) => void;
}) {
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const values = data.categories.map((item) => ({
    ...item,
    value: metric === "duration" ? item.durationMinutes : item.entries,
  }));
  const total = values.reduce((sum, item) => sum + item.value, 0);
  const segments = values.map((item, index) => ({
    ...item,
    length: total > 0 ? (item.value / total) * circumference : 0,
    offset:
      total > 0
        ? (values
            .slice(0, index)
            .reduce((sum, preceding) => sum + preceding.value, 0) /
            total) *
          circumference
        : 0,
  }));

  return (
    <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)] md:items-center">
      <div className="relative mx-auto size-52" role="img" aria-label={`Category distribution by ${metric === "duration" ? "learning hours" : "activities"}`}>
        <svg viewBox="0 0 192 192" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="96" cy="96" r={radius} fill="none" stroke="#f5f5f4" strokeWidth="30" />
          {segments.map((item) => {
            return (
              <circle
                key={item.category}
                cx="96"
                cy="96"
                r={radius}
                fill="none"
                stroke={categoryColors[item.category]}
                strokeWidth={selected === item.category ? 34 : 30}
                strokeDasharray={`${Math.max(0, item.length - 2)} ${circumference}`}
                strokeDashoffset={-item.offset}
                className="cursor-pointer transition-[opacity,stroke-width] duration-200 motion-reduce:transition-none"
                opacity={selected === "all" || selected === item.category ? 1 : 0.2}
                onClick={() => onSelect(selected === item.category ? "all" : item.category)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className="text-2xl font-bold tabular-nums text-stone-950">
            {metric === "duration" ? formatHours(total) : formatNumber(total)}
          </span>
          <span className="mt-1 text-xs text-stone-500">
            {metric === "duration" ? "learning time" : "activities"}
          </span>
        </div>
      </div>

      <div className="space-y-1">
        <button
          type="button"
          onClick={() => onSelect("all")}
          aria-pressed={selected === "all"}
          className="flex min-h-10 w-full items-center justify-between rounded-lg px-3 text-left text-sm transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 aria-pressed:bg-brand-50"
        >
          <span className="font-semibold text-stone-800">All categories</span>
          <span className="text-xs text-stone-500">Clear filter</span>
        </button>
        {values.map((item) => (
          <button
            key={item.category}
            type="button"
            onClick={() => onSelect(selected === item.category ? "all" : item.category)}
            aria-pressed={selected === item.category}
            className="grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 aria-pressed:bg-brand-50"
          >
            <span className="size-2.5 rounded-full" style={{ background: categoryColors[item.category] }} />
            <span className="text-sm font-medium leading-5 text-stone-700">
              {categoryLabel(item.category)}
            </span>
            <span className="text-sm font-semibold tabular-nums text-stone-900">
              {metric === "duration" ? formatHours(item.value) : formatNumber(item.value)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function TrendChart({
  data,
  metric,
}: {
  data: AdminAnalyticsData;
  metric: ChartMetric;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const trendRef = useRef<HTMLDivElement>(null);
  const latestKey =
    [...data.trend].reverse().find((item) => item.entries > 0)?.key ??
    data.trend.at(-1)?.key ??
    null;
  const effectiveSelectedKey = data.trend.some(
    (item) => item.key === selectedKey,
  )
    ? selectedKey
    : latestKey;
  const selected = data.trend.find(
    (item) => item.key === effectiveSelectedKey,
  );
  useEffect(() => {
    const container = trendRef.current;
    const target = container?.querySelector<HTMLElement>(
      `[data-trend-key="${effectiveSelectedKey}"]`,
    );
    if (!container || !target) return;
    const left = target.offsetLeft - (container.clientWidth - target.clientWidth) / 2;
    container.scrollTo({
      left: Math.max(0, left),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }, [effectiveSelectedKey]);
  const max = Math.max(
    1,
    ...data.trend.map((item) =>
      metric === "duration" ? item.durationMinutes : item.entries,
    ),
  );

  return (
    <div>
      <div className="flex min-h-14 items-start justify-between gap-4 border-b border-stone-100 pb-4">
        <div>
          <p className="text-xs font-medium text-stone-500">Selected period point</p>
          <p className="mt-1 text-sm font-semibold text-stone-900">
            {selected?.label ?? "No activity"}
          </p>
        </div>
        <div className="text-right" aria-live="polite">
          <p className="text-xl font-bold tabular-nums text-brand-900">
            {metric === "duration"
              ? formatHours(selected?.durationMinutes ?? 0)
              : formatNumber(selected?.entries ?? 0)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {selected?.participatingStaff ?? 0} participating staff
          </p>
        </div>
      </div>
      <div ref={trendRef} className="mt-5 flex h-48 items-end gap-1 overflow-x-auto pb-1 sm:gap-2 xl:overflow-x-hidden" aria-label="Activity trend">
        {data.trend.map((item) => {
          const value = metric === "duration" ? item.durationMinutes : item.entries;
          const height = value > 0 ? Math.max(6, (value / max) * 100) : 2;
          return (
            <button
              key={item.key}
              data-trend-key={item.key}
              type="button"
              onClick={() => setSelectedKey(item.key)}
              aria-label={`${item.label}: ${metric === "duration" ? formatHours(value) : `${value} activities`}`}
              aria-pressed={effectiveSelectedKey === item.key}
              className="group flex h-full min-w-12 flex-1 flex-col items-center justify-end gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 xl:min-w-8"
            >
              <span className="relative flex h-full w-full items-end justify-center">
                <span
                  className="block w-full max-w-9 rounded-t-md bg-brand-200 transition-[height,background-color] duration-200 group-hover:bg-brand-400 group-aria-pressed:bg-brand-700 motion-reduce:transition-none"
                  style={{ height: `${height}%` }}
                />
              </span>
              <span className="whitespace-nowrap text-[11px] text-stone-500 group-aria-pressed:font-semibold group-aria-pressed:text-brand-800">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function AdminAnalytics() {
  const [period, setPeriod] = useState<DashboardPeriod>("yearly");
  const [selectedValue, setSelectedValue] = useState("");
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [data, setData] = useState<AdminAnalyticsData | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [metric, setMetric] = useState<ChartMetric>("duration");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [staffSort, setStaffSort] = useState<StaffSort>("most");

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ period });
    if (selectedValue) query.set("value", selectedValue);
    if (selectedUnitId) query.set("unitId", selectedUnitId);
    void apiRequest<{ data: AdminAnalyticsData }>(
      `/api/admin/analytics?${query.toString()}`,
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
  }, [attempt, period, selectedUnitId, selectedValue]);

  function changePeriod(nextPeriod: DashboardPeriod) {
    if (nextPeriod === period || !data) return;
    setState("loading");
    setSelectedStaffId(null);
    setPeriod(nextPeriod);
    setSelectedValue(data.periods.current[nextPeriod]);
  }

  function changePeriodValue(nextValue: string) {
    setState("loading");
    setSelectedStaffId(null);
    setSelectedValue(nextValue);
  }

  function changeUnit(nextUnitId: string) {
    setState("loading");
    setSelectedStaffId(null);
    setSelectedUnitId(nextUnitId);
  }

  const rankedStaff = useMemo(
    () =>
      data
        ? [...data.staff]
            .sort(
              (left, right) =>
                (staffSort === "most"
                  ? right.entries - left.entries
                  : left.entries - right.entries) ||
                (staffSort === "most"
                  ? right.durationMinutes - left.durationMinutes
                  : left.durationMinutes - right.durationMinutes) ||
                left.name.localeCompare(right.name),
            )
        : [],
    [data, staffSort],
  );

  const units = useMemo(() => {
    if (!data) return [];
    const byUnit = new Map<
      string,
      { unit: string; staff: number; active: number; entries: number; durationMinutes: number }
    >();
    for (const person of data.staff) {
      const current = byUnit.get(person.unitId) ?? {
        unit: person.unit,
        staff: 0,
        active: 0,
        entries: 0,
        durationMinutes: 0,
      };
      const entries = metricValue(person, category, "entries");
      const durationMinutes = metricValue(person, category, "duration");
      current.staff += 1;
      current.entries += entries;
      current.durationMinutes += durationMinutes;
      if (entries > 0) current.active += 1;
      byUnit.set(person.unitId, current);
    }
    return [...byUnit.values()].sort(
      (left, right) =>
        (metric === "duration" ? right.durationMinutes - left.durationMinutes : right.entries - left.entries) ||
        left.unit.localeCompare(right.unit),
    );
  }, [category, data, metric]);

  const showUnitParticipation = units.length > 1;
  const selectedStaff =
    data?.staff.find((staff) => staff.personId === selectedStaffId) ?? null;
  const chartData = useMemo(() => {
    if (!data || !selectedStaff) return data;
    return {
      ...data,
      categories: data.categories.map((categorySummary) => {
        const staffCategory = selectedStaff.categories[categorySummary.category];
        return {
          ...categorySummary,
          ...staffCategory,
          staffCount: staffCategory.entries > 0 ? 1 : 0,
        };
      }),
    };
  }, [data, selectedStaff]);

  const categoryCopy = category === "all" ? "All categories" : categoryLabel(category);
  const isInitialLoading = state === "loading" && !data;

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8">
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white" aria-busy={state === "loading"}>
        <header className="flex flex-col gap-4 border-b border-stone-200 px-5 py-5 sm:flex-row sm:items-start sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
              <ChartNoAxesCombined aria-hidden="true" size={22} strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <h1 className="text-xl font-bold tracking-[-0.02em] text-brand-900 sm:text-2xl">
                Staff Analytics
              </h1>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-stone-600">
              Participation, learning time, and category patterns for {data?.scope.allUnits ? "all accessible units" : data?.scope.label ?? "your staff scope"}.
              </p>
            </div>
          </div>
          <div role="group" className="inline-flex self-start rounded-xl bg-stone-100 p-1" aria-label="Chart metric">
            {(["duration", "entries"] as const).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMetric(item)}
                aria-pressed={metric === item}
                className="min-h-9 rounded-lg px-3 text-xs font-semibold text-stone-600 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 aria-pressed:bg-white aria-pressed:text-brand-900 aria-pressed:shadow-sm"
              >
                {item === "duration" ? "Learning time" : "Activities"}
              </button>
            ))}
          </div>
        </header>

        <PeriodFilter
          period={period}
          value={selectedValue}
          periods={data?.periods ?? null}
          disabled={state === "loading"}
          onPeriodChange={changePeriod}
          onValueChange={changePeriodValue}
        />

        {data?.scope.canFilterUnits ? (
          <div className="flex border-b border-stone-200 px-5 py-4 sm:justify-end sm:px-6 lg:px-8">
            <label className="grid w-full min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 text-sm font-medium text-stone-700 sm:flex sm:w-auto">
              <span className="shrink-0">Unit</span>
              <span className="relative min-w-0 flex-1 sm:min-w-72">
                <select
                  value={selectedUnitId}
                  disabled={state === "loading"}
                  onChange={(event) => changeUnit(event.target.value)}
                  className="min-h-11 w-full appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-10 text-base text-stone-900 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-wait disabled:bg-stone-50"
                >
                  <option value="">All units</option>
                  {data.scope.units.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.label}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  size={16}
                  strokeWidth={1.8}
                  className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500"
                />
              </span>
            </label>
          </div>
        ) : null}

        {state === "error" ? (
          <div className="grid place-items-center px-6 py-20 text-center">
            <AlertCircle aria-hidden="true" className="size-8 text-red-600" />
            <h2 className="mt-4 text-base font-semibold text-stone-950">Analytics could not be loaded</h2>
            <p className="mt-2 max-w-md text-sm leading-6 text-stone-600">
              Check the Central directory and database connection, then try again.
            </p>
            <button
              type="button"
              onClick={() => { setState("loading"); setAttempt((value) => value + 1); }}
              className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-700 px-5 text-sm font-semibold text-white hover:bg-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
            >
              <RefreshCcw aria-hidden="true" className="size-4" />
              Try again
            </button>
          </div>
        ) : isInitialLoading ? (
          <div className="animate-pulse px-5 py-8 sm:px-6 lg:px-8" aria-label="Loading staff analytics">
            <div className="h-20 rounded-xl bg-stone-100" />
            <div className="mt-8 grid gap-6 xl:grid-cols-2">
              <div className="h-80 rounded-xl bg-stone-100" />
              <div className="h-80 rounded-xl bg-stone-100" />
            </div>
          </div>
        ) : data ? (
          <div className={state === "loading" ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <div className="grid grid-cols-2 xl:grid-cols-5">
              {[
                ["Staff in scope", formatNumber(data.summary.totalStaff), <UsersRound key="staff" className="size-4" />],
                ["Participating", `${formatNumber(data.summary.participationRate, 1)}%`, <UsersRound key="participating" className="size-4" />],
                ["Activities", formatNumber(data.summary.totalEntries), <ListChecks key="entries" className="size-4" />],
                ["Learning time", formatHours(data.summary.totalDurationMinutes), <Clock3 key="time" className="size-4" />],
                ["Avg. per participant", formatHours(data.summary.averageMinutesPerParticipant), <ChartNoAxesCombined key="average" className="size-4" />],
              ].map(([label, value, icon]) => (
                <div key={String(label)} className="border-b border-stone-200 px-5 py-5 odd:border-r even:border-r-0 last:col-span-2 last:border-r-0 sm:px-6 xl:col-span-1 xl:border-r xl:even:border-r xl:last:col-span-1 xl:last:border-r-0">
                  <div className="flex items-center gap-2 text-stone-500">{icon}<span className="text-xs font-medium">{label}</span></div>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-stone-950">{value}</p>
                </div>
              ))}
            </div>

            {data.summary.totalEntries === 0 ? (
              <div className="grid place-items-center px-6 py-20 text-center">
                <ChartNoAxesCombined aria-hidden="true" className="size-9 text-stone-300" />
                <h2 className="mt-4 text-base font-semibold text-stone-900">No staff activity in this period</h2>
                <p className="mt-2 max-w-md text-sm leading-6 text-stone-600">Choose another period or review the staff directory for individual activity.</p>
              </div>
            ) : (
              <>
                <div className="grid border-b border-stone-200 xl:grid-cols-2 xl:divide-x xl:divide-stone-200">
                  <section className="px-5 py-7 sm:px-6 lg:px-8" aria-labelledby="category-distribution-title">
                    <div className="mb-6 flex items-center justify-between gap-4">
                      <div>
                        <h2 id="category-distribution-title" className="text-base font-bold text-stone-950">
                          Category distribution{selectedStaff ? ` · ${selectedStaff.name}` : ""}
                        </h2>
                        <p className="mt-1 text-sm text-stone-500">
                          {selectedStaff
                            ? "Showing this staff member's activity by category."
                            : "Select a staff member below to inspect their category mix."}
                        </p>
                      </div>
                      {category !== "all" || selectedStaff ? (
                        <button
                          type="button"
                          onClick={() => {
                            setCategory("all");
                            setSelectedStaffId(null);
                          }}
                          className="text-xs font-semibold text-brand-700 hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                        >
                          Clear
                        </button>
                      ) : null}
                    </div>
                    <DonutChart data={chartData ?? data} metric={metric} selected={category} onSelect={setCategory} />
                  </section>

                  <section className="min-w-0 border-t border-stone-200 px-5 py-7 sm:px-6 lg:px-8 xl:border-t-0" aria-labelledby="activity-trend-title">
                    <div className="mb-6">
                      <h2 id="activity-trend-title" className="text-base font-bold text-stone-950">Activity trend</h2>
                      <p className="mt-1 text-sm text-stone-500">Click a bar to inspect participation at that point.</p>
                    </div>
                    <TrendChart data={data} metric={metric} />
                  </section>
                </div>

                <div className={showUnitParticipation ? "grid xl:grid-cols-[minmax(0,1.1fr)_minmax(360px,0.9fr)] xl:divide-x xl:divide-stone-200" : ""}>
                  {showUnitParticipation ? (
                    <section className="overflow-hidden px-5 py-7 sm:px-6 lg:px-8" aria-labelledby="unit-participation-title">
                      <div className="mb-5 flex items-end justify-between gap-4">
                        <div>
                          <h2 id="unit-participation-title" className="text-base font-bold text-stone-950">Unit participation</h2>
                          <p className="mt-1 text-sm text-stone-500">{categoryCopy} · ranked by {metric === "duration" ? "learning time" : "activities"}</p>
                        </div>
                        <span className="shrink-0 text-xs text-stone-500">{units.length} units</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[620px] text-left text-sm">
                          <thead className="border-y border-stone-200 bg-stone-50 text-xs text-stone-500">
                            <tr><th className="px-3 py-3 font-semibold">Unit</th><th className="px-3 py-3 font-semibold">Participation</th><th className="px-3 py-3 text-right font-semibold">Activities</th><th className="px-3 py-3 text-right font-semibold">Time</th></tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100">
                            {units.map((unit) => {
                              const rate = unit.staff > 0 ? (unit.active / unit.staff) * 100 : 0;
                              return (
                                <tr key={unit.unit}>
                                  <td className="px-3 py-3 font-semibold text-stone-900">{unit.unit}</td>
                                  <td className="px-3 py-3">
                                    <div className="flex items-center gap-3"><span className="w-16 text-xs tabular-nums text-stone-600">{unit.active}/{unit.staff}</span><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-stone-100"><span className="block h-full rounded-full bg-brand-600" style={{ width: `${rate}%` }} /></span></div>
                                  </td>
                                  <td className="px-3 py-3 text-right tabular-nums text-stone-700">{formatNumber(unit.entries)}</td>
                                  <td className="px-3 py-3 text-right font-semibold tabular-nums text-stone-900">{formatHours(unit.durationMinutes)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </section>
                  ) : null}

                  <section className={`border-t border-stone-200 px-5 py-7 sm:px-6 lg:px-8 ${showUnitParticipation ? "xl:border-t-0" : ""}`} aria-labelledby="top-staff-title">
                    <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <h2 id="top-staff-title" className="text-base font-bold text-stone-950">Top staff</h2>
                        <p className="mt-1 text-sm text-stone-500">All staff · select one to update the pie chart</p>
                      </div>
                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className="shrink-0 text-xs text-stone-500">{rankedStaff.length} staff</span>
                        <label>
                          <span className="sr-only">Sort activities</span>
                          <span className="relative block">
                            <select
                              value={staffSort}
                              onChange={(event) => setStaffSort(event.target.value as StaffSort)}
                              className="min-h-10 appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-9 text-sm font-medium text-stone-800 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100"
                            >
                              <option value="most">Most to least</option>
                              <option value="least">Least to most</option>
                            </select>
                            <ChevronDown
                              aria-hidden="true"
                              size={15}
                              strokeWidth={1.8}
                              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500"
                            />
                          </span>
                        </label>
                      </div>
                    </div>
                    <ol className="divide-y divide-stone-100">
                      {rankedStaff.map((staff, index) => {
                        const isSelected = selectedStaffId === staff.personId;
                        return (
                          <li key={staff.personId}>
                            <button
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                setCategory("all");
                                setSelectedStaffId(isSelected ? null : staff.personId);
                              }}
                              className="grid min-h-16 w-full grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 aria-pressed:bg-brand-50"
                            >
                              <span className="text-sm font-bold tabular-nums text-stone-400">{index + 1}</span>
                              <span className="min-w-0">
                                <span className="block truncate text-sm font-semibold text-stone-900">{staff.name}</span>
                                <span className="mt-0.5 block truncate text-xs text-stone-500">{staff.unit}</span>
                              </span>
                              <span className="text-right">
                                <span className="block text-sm font-bold tabular-nums text-brand-900">{formatNumber(staff.entries)} activities</span>
                                <span className="mt-0.5 block text-xs text-stone-500">{formatHours(staff.durationMinutes)}</span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                </div>
              </>
            )}
          </div>
        ) : null}
      </section>
    </div>
  );
}

