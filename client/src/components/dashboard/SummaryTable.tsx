import { categoryColors, type DashboardData } from "../../lib/dashboard";
import { categoryLabel, categoryOptions } from "../../lib/idp";

const numberFormat = new Intl.NumberFormat("en-GB", {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

const statusConfig = {
  green: {
    label: "Fresh",
    className:
      "border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green-text)]",
  },
  yellow: {
    label: "Needs update",
    className:
      "border-[var(--status-yellow-border)] bg-[var(--status-yellow-bg)] text-[var(--status-yellow-text)]",
  },
  red: {
    label: "Outdated",
    className:
      "border-[var(--status-red-border)] bg-[var(--status-red-bg)] text-[var(--status-red-text)]",
  },
  none: {
    label: "N/A",
    className: "border-stone-200 bg-stone-50 text-stone-600",
  },
} as const;

export function SummaryTable({ data }: { data: DashboardData }) {
  return (
    <section className="min-w-0 border-t border-stone-200 xl:border-l xl:border-t-0">
      <div className="px-5 pb-4 pt-5 sm:px-6 lg:px-8 lg:pt-8">
        <h2 className="text-base font-semibold text-stone-950">Category summary</h2>
        <p className="mt-1 text-sm text-stone-500">
          Hours, achievement, and most recent submission in the selected period.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] border-separate border-spacing-0">
          <thead>
            <tr>
              {[
                "Category",
                "Learning hours",
                "Achievement",
                "Last update",
              ].map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="border-y border-brand-100 bg-brand-50 px-5 py-3 text-left text-xs font-semibold uppercase tracking-[0.06em] text-brand-900 first:pl-6"
                >
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {categoryOptions.map(({ id }) => {
              const item = data.summary[id];
              const status = statusConfig[item.status];
              return (
                <tr key={id} className="last:[&>td]:border-b-0">
                  <td className="border-b border-stone-100 px-5 py-4 pl-6 text-sm font-medium text-stone-900">
                    <span className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: categoryColors[id] }}
                      />
                      {categoryLabel(id)}
                    </span>
                  </td>
                  <td className="border-b border-stone-100 px-5 py-4 text-sm tabular-nums text-stone-600">
                    <span className="font-semibold text-stone-950">
                      {numberFormat.format(item.achieved)}h
                    </span>{" "}
                    / {numberFormat.format(item.target)}h
                  </td>
                  <td className="border-b border-stone-100 px-5 py-4">
                    <div className="flex items-center gap-3">
                      <div
                        className="h-2 w-28 overflow-hidden rounded-full bg-stone-100"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(0, item.rate))}%`,
                            backgroundColor: categoryColors[id],
                          }}
                        />
                      </div>
                      <span className="min-w-14 text-right text-sm font-semibold tabular-nums text-stone-900">
                        {numberFormat.format(item.rate)}%
                      </span>
                    </div>
                  </td>
                  <td className="border-b border-stone-100 px-5 py-4 text-sm text-stone-600">
                    <div className="flex items-center gap-3">
                      <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${status.className}`}>
                        {status.label}
                      </span>
                      <span className="tabular-nums">
                        {item.lastUpdate
                          ? dateFormat.format(new Date(item.lastUpdate))
                          : "No data"}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
