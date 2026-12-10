import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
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
  const [isOpen, setIsOpen] = useState(false);
  const [mobilePeriodFocused, setMobilePeriodFocused] = useState(false);

  const selectedOption = periods?.options[period]?.find(
    (option) => option.value === value,
  );

  const statusColors = {
    active: "text-emerald-600",
    completed: "text-stone-500",
    upcoming: "text-amber-700",
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "active":
        return "Active";
      case "completed":
        return "Completed";
      case "upcoming":
        return "Upcoming";
      default:
        return "";
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3 border-b border-stone-200 px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
      {/* Mobile Period Type */}
      <label className="grid min-w-0 grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-3 text-sm font-medium text-stone-700 sm:hidden">
        <span>View</span>

        <div className="relative min-w-0">
          <select
            value={period}
            disabled={disabled}
            onFocus={() => setMobilePeriodFocused(true)}
            onBlur={() => setMobilePeriodFocused(false)}
            onChange={(event) => {
              setMobilePeriodFocused(false);
              onPeriodChange(event.target.value as DashboardPeriod);
            }}
            className="min-h-11 w-full appearance-none rounded-xl border border-stone-300 bg-white py-2 pl-3 pr-10 text-base text-stone-900 outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-wait disabled:bg-stone-50"
          >
            {dashboardPeriods.map((item) => (
              <option key={item} value={item}>
                {dashboardPeriodLabels[item]}
              </option>
            ))}
          </select>

          {mobilePeriodFocused ? <ChevronUp size={16} strokeWidth={1.8} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" /> : <ChevronDown size={16} strokeWidth={1.8} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-stone-500" />}
        </div>
      </label>

      {/* Desktop Period Type */}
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

      {/* Period Filter */}
      <div className="flex min-w-0 flex-col items-end gap-2 sm:flex-1">
        {/* Row 1: Period + Dropdown */}
        <div className="flex w-full min-w-0 items-center justify-end gap-3">
          <span className="shrink-0 text-sm font-medium text-stone-700">
            Period
          </span>

          <div className="relative w-full min-w-0 shrink sm:w-74 sm:shrink-0">
            <button
              type="button"
              disabled={disabled || !periods}
              aria-expanded={isOpen}
              onClick={() => setIsOpen((prev) => !prev)}
              className="flex min-h-11 w-full items-center justify-between rounded-xl border border-stone-300 bg-white px-3 py-2 text-left text-sm outline-none transition focus:border-brand-600 focus:ring-3 focus:ring-brand-100 disabled:cursor-wait disabled:bg-stone-50"
            >
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <span className="truncate text-stone-900">
                  {selectedOption?.label ?? "Select period"}
                </span>

                {selectedOption?.status && (
                  <span
                    className={`shrink-0 font-medium ${statusColors[selectedOption.status]}`}
                  >
                    · {getStatusLabel(selectedOption.status)}
                  </span>
                )}
              </span>

              {isOpen ? (
                <ChevronUp
                  size={16}
                  strokeWidth={1.8}
                  className="shrink-0 text-stone-500"
                />
              ) : (
                <ChevronDown
                  size={16}
                  strokeWidth={1.8}
                  className="shrink-0 text-stone-500"
                />
              )}
            </button>

            {/* Dropdown Options */}
            {isOpen && (
              <div className="absolute left-0 right-0 z-20 mt-2 overflow-hidden rounded-xl border border-stone-200 bg-white p-1 shadow-lg">
                {(periods?.options[period] ?? []).map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      onValueChange(option.value);
                      setIsOpen(false);
                    }}
                    className={`flex min-h-10 w-full items-center gap-1.5 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-stone-50 ${
                      value === option.value ? "bg-stone-50" : ""
                    }`}
                  >
                    <span className="text-stone-900">{option.label}</span>

                    {option.status && (
                      <span
                        className={`font-medium ${statusColors[option.status]}`}
                      >
                        · {getStatusLabel(option.status)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Row 2: Upcoming Notice */}
        {selectedOption?.status === "upcoming" && (
          <div className="ml-auto w-fit rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-normal leading-5 text-amber-900">
            This {period === "semester" ? "semester" : "academic year"} has not started yet. You can view this period,
            but new IDP activities are recorded according to their activity
            date.
          </div>
        )}
      </div>
    </div>
  );
}
