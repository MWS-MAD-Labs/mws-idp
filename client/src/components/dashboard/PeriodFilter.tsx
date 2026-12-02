import { ChevronDown } from "lucide-react";
import {
  dashboardPeriodLabels,
  dashboardPeriods,
  type DashboardPeriod,
  type DashboardPeriods,
} from "../../lib/dashboard";

type PeriodFilterProps = {
  period: DashboardPeriod;
  value: string;
  periods: DashboardPeriods | null;
  disabled?: boolean;
  onPeriodChange: (period: DashboardPeriod) => void;
  onValueChange: (value: string) => void;
};

export function PeriodFilter({
  period,
  value,
  periods,
  disabled,
  onPeriodChange,
  onValueChange,
}: PeriodFilterProps) {
  return (
    <div className="flex flex-col gap-3 border-b border-stone-200 px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
      <label className="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 text-sm font-medium text-stone-700 sm:hidden">
        <span>View</span>
        <div className="relative min-w-0">
          <select
            value={period}
            disabled={disabled}
            onChange={(event) =>
              onPeriodChange(event.target.value as DashboardPeriod)
            }
            className="min-h-11 w-full appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-10 text-base text-stone-900 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-wait disabled:bg-stone-50"
          >
            {dashboardPeriods.map((item) => (
              <option key={item} value={item}>
                {dashboardPeriodLabels[item]}
              </option>
            ))}
          </select>
          <ChevronDown
            size={16}
            strokeWidth={1.8}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500"
          />
        </div>
      </label>

      <div
        role="group"
        className="hidden rounded-xl bg-stone-100 p-1 sm:inline-grid sm:grid-cols-4"
        aria-label="Dashboard period"
      >
        {dashboardPeriods.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={period === item}
            disabled={disabled}
            onClick={() => onPeriodChange(item)}
            className="min-h-10 rounded-lg px-4 py-2 text-sm font-medium text-stone-600 transition-colors hover:text-brand-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 disabled:cursor-wait disabled:opacity-60 aria-pressed:bg-white aria-pressed:text-brand-900 aria-pressed:shadow-sm"
          >
            {dashboardPeriodLabels[item]}
          </button>
        ))}
      </div>

      <label className="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 text-sm font-medium text-stone-700 sm:flex">
        <span className="shrink-0">Period</span>
        <div className="relative min-w-0 flex-1 sm:min-w-64">
          <select
            value={value}
            disabled={disabled || !periods}
            onChange={(event) => onValueChange(event.target.value)}
            className="min-h-11 w-full appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-10 text-base text-stone-900 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-wait disabled:bg-stone-50"
          >
            {(periods?.options[period] ?? []).map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>

          <ChevronDown
            size={16}
            strokeWidth={1.8}
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500"
          />
        </div>
      </label>
    </div>
  );
}
