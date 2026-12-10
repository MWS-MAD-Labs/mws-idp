import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  formatAnalyticsPercent,
  type AdminAnalyticsData,
} from "../../lib/admin-analytics";
import { categoryColors } from "../../lib/dashboard";
import { categoryLabel, type IdpCategory } from "../../lib/idp";

export type CategoryFilter = IdpCategory | "all";

function formatHours(minutes: number) {
  return `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(minutes / 60)} hr`;
}

export function ContributionChart({
  data,
  selected = "all",
  onSelect,
}: {
  data: AdminAnalyticsData;
  selected?: CategoryFilter;
  onSelect?: (category: CategoryFilter) => void;
}) {
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const segments = data.categories.map((item, index) => ({
    ...item,
    length: (item.contributionRate / 100) * circumference,
    offset:
      (data.categories
        .slice(0, index)
        .reduce((sum, preceding) => sum + preceding.contributionRate, 0) /
        100) *
      circumference,
  }));
  const selectedCategory = data.categories.find(
    (item) => item.category === selected,
  );

  return (
    <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)] md:items-center">
      <div
        className="relative mx-auto size-52"
        role="img"
        aria-label={`Category contribution. ${data.categories.map((item) => `${categoryLabel(item.category)} ${formatAnalyticsPercent(item.contributionRate)}`).join(", ")}`}
      >
        <svg viewBox="0 0 192 192" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="96" cy="96" r={radius} fill="none" stroke="#f5f5f4" strokeWidth="30" />
          {segments.map((item) => (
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
              className="transition-[opacity,stroke-width] duration-200 motion-reduce:transition-none"
              opacity={selected === "all" || selected === item.category ? 1 : 0.2}
            />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className="text-2xl font-bold tabular-nums text-stone-950">
            {formatAnalyticsPercent(selectedCategory?.contributionRate ?? (data.summary.totalEntries > 0 ? 100 : 0))}
          </span>
          <span className="mt-1 text-xs text-stone-500">
            {selectedCategory ? categoryLabel(selectedCategory.category) : "total contribution"}
          </span>
        </div>
      </div>

      <div className="space-y-1">
        {onSelect ? (
          <button
            type="button"
            onClick={() => onSelect("all")}
            aria-pressed={selected === "all"}
            className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 text-left text-sm transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 aria-pressed:bg-brand-50"
          >
            <span className="font-semibold text-stone-800">All categories</span>
            <span className="text-xs text-stone-500">Clear filter</span>
          </button>
        ) : null}
        {data.categories.map((item) => {
          const content = (
            <>
              <span className="size-2.5 rounded-full" style={{ background: categoryColors[item.category] }} />
              <span className="text-sm font-medium leading-5 text-stone-700">
                {categoryLabel(item.category)}
              </span>
              <span className="text-sm font-semibold tabular-nums text-stone-900">
                {formatAnalyticsPercent(item.contributionRate)}
              </span>
            </>
          );
          return onSelect ? (
            <button
              key={item.category}
              type="button"
              onClick={() => onSelect(selected === item.category ? "all" : item.category)}
              aria-pressed={selected === item.category}
              className="grid min-h-11 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-stone-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 aria-pressed:bg-brand-50"
            >
              {content}
            </button>
          ) : (
            <div key={item.category} className="grid min-h-11 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3">
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function TargetAchievementChart({ data }: { data: AdminAnalyticsData }) {
  const rows = [
    { label: "Overall achievement", ...data.targetAchievement.overall },
    ...data.targetAchievement.categories.map((item) => ({
      label: categoryLabel(item.category),
      ...item,
    })),
  ];

  return (
    <div className="space-y-4">
      {rows.map((item, index) => (
        <div key={item.label} className={index === 0 ? "pb-4 border-b border-stone-100" : ""}>
          <div className="mb-2 flex items-baseline justify-between gap-4">
            <span className={index === 0 ? "text-sm font-bold text-stone-950" : "text-sm font-medium text-stone-700"}>
              {item.label}
            </span>
            <span className="text-sm font-bold tabular-nums text-brand-900">
              {formatAnalyticsPercent(item.rate)}
            </span>
          </div>
          <div
            className="h-2.5 overflow-hidden rounded-full bg-stone-100"
            role="progressbar"
            aria-label={`${item.label} target achievement`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, item.rate)}
            title={`${item.achievedHours} of ${item.targetHours} target hours`}
          >
            <span
              className="block h-full rounded-full bg-brand-700 transition-[width] duration-300 motion-reduce:transition-none"
              style={{ width: `${Math.min(100, Math.max(0, item.rate))}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function TrendChart({ data }: { data: AdminAnalyticsData }) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const trendRef = useRef<HTMLDivElement>(null);
  const latestKey =
    [...data.trend].reverse().find((item) => item.durationMinutes > 0)?.key ??
    data.trend.at(-1)?.key ??
    null;
  const effectiveSelectedKey = data.trend.some((item) => item.key === selectedKey)
    ? selectedKey
    : latestKey;
  const selected = data.trend.find((item) => item.key === effectiveSelectedKey);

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

  const max = Math.max(1, ...data.trend.map((item) => item.durationMinutes));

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
            {formatHours(selected?.durationMinutes ?? 0)}
          </p>
          <p className="mt-1 text-xs text-stone-500">
            {selected?.participatingStaff ?? 0} participating staff
          </p>
        </div>
      </div>
      <div ref={trendRef} className="mt-5 flex h-48 items-end gap-1 overflow-x-auto pb-1 sm:gap-2" aria-label="Activity trend in hours">
        {data.trend.map((item) => {
          const height = item.durationMinutes > 0
            ? Math.max(6, (item.durationMinutes / max) * 100)
            : 2;
          return (
            <button
              key={item.key}
              data-trend-key={item.key}
              type="button"
              onClick={() => setSelectedKey(item.key)}
              aria-label={`${item.label}: ${formatHours(item.durationMinutes)}`}
              aria-pressed={effectiveSelectedKey === item.key}
              className="group flex h-full min-w-12 flex-1 flex-col items-center justify-end gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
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

export function CollapsibleTrendChart({
  data,
  description,
}: {
  data: AdminAnalyticsData;
  description: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const contentId = useId();

  return (
    <div>
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={contentId}
        onClick={() => setIsOpen((value) => !value)}
        className="group flex min-h-11 w-full items-center justify-between gap-4 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-700"
      >
        <span>
          <span className="block text-base font-bold text-stone-950">Activity trend</span>
          <span className="mt-1 block text-sm text-stone-500">{description}</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-600 transition-colors group-hover:bg-stone-200">
          {isOpen ? (
            <ChevronUp
              aria-hidden="true"
              className="size-5 transition-transform duration-200 motion-reduce:transition-none"
            />
          ) : (
            <ChevronDown
              aria-hidden="true"
              className="size-5 transition-transform duration-200 motion-reduce:transition-none"
            />
          )}
        </span>
      </button>
      {isOpen ? (
        <div id={contentId} className="mt-6 border-t border-stone-100 pt-6">
           <TrendChart data={data} />
        </div>
      ) : null}
    </div>
  );
}
