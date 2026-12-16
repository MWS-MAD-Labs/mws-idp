import {
  categoryColors,
  type DashboardData,
} from "../../lib/dashboard";
import { categoryLabel, categoryOptions } from "../../lib/idp";

const chartLabels: Record<(typeof categoryOptions)[number]["id"], string[]> = {
  career: ["Career"],
  "physical-health": ["Physical", "Health"],
  spirituality: ["Spirituality"],
  "mental-health": ["Mental", "Health"],
  community: ["Community", "Involvement"],
};

export function RadarChart({ data }: { data: DashboardData }) {
  const size = 460;
  const center = size / 2;
  const radius = 128;
  const labelRadius = 154;
  const angleStep = (Math.PI * 2) / categoryOptions.length;
  const startAngle = -Math.PI / 2;
  const rates = categoryOptions.map(({ id }) => data.summary[id].rate);
  const chartMax = Math.max(100, Math.ceil(Math.max(...rates) / 25) * 25);

  const point = (index: number, pointRadius: number) => {
    const angle = startAngle + index * angleStep;
    return {
      x: center + Math.cos(angle) * pointRadius,
      y: center + Math.sin(angle) * pointRadius,
    };
  };
  const polygon = (scale: number) =>
    categoryOptions
      .map((_, index) => {
        const value = point(index, radius * scale);
        return `${value.x},${value.y}`;
      })
      .join(" ");
  const valuePoints = rates
    .map((rate, index) => {
      const value = point(index, radius * (rate / chartMax));
      return `${value.x},${value.y}`;
    })
    .join(" ");
  const description = categoryOptions
    .map(({ id }) => `${categoryLabel(id)} ${data.summary[id].rate}%`)
    .join(", ");
  const tickerItems = categoryOptions.map(({ id }) => ({
    id,
    label: categoryLabel(id),
    rate: data.summary[id].rate,
  }));

  return (
    <figure className="min-w-0 p-5 sm:p-6 lg:p-8">
      <figcaption className="mb-2 text-base font-semibold text-stone-950">
        Target achievement
      </figcaption>
      <p className="text-sm text-stone-500">
        Progress against the target for this period. Scale up to {chartMax}%.
      </p>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={`Learning target radar chart. ${description}`}
        className="mx-auto mt-3 w-full max-w-[460px]"
      >
        {[0.25, 0.5, 0.75, 1].map((level) => (
          <polygon
            key={level}
            points={polygon(level)}
            fill="none"
            stroke="#e7e5e4"
            strokeWidth="1"
          />
        ))}
        {categoryOptions.map((_, index) => {
          const end = point(index, radius);
          return (
            <line
              key={index}
              x1={center}
              y1={center}
              x2={end.x}
              y2={end.y}
              stroke="#e7e5e4"
              strokeWidth="1"
            />
          );
        })}
        <polygon
          points={valuePoints}
          fill="var(--color-brand-200)"
          fillOpacity="0.72"
          stroke="var(--color-brand-700)"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {rates.map((rate, index) => {
          const value = point(index, radius * (rate / chartMax));
          const category = categoryOptions[index].id;
          return (
            <circle
              key={category}
              cx={value.x}
              cy={value.y}
              r="4"
              fill={categoryColors[category]}
              stroke="white"
              strokeWidth="2"
            />
          );
        })}
        {categoryOptions.map(({ id }, index) => {
          const value = point(index, labelRadius);
          const anchor =
            Math.abs(value.x - center) < 8
              ? "middle"
              : value.x > center
                ? "start"
                : "end";
          return (
            <text
              key={id}
              x={value.x}
              y={value.y}
              textAnchor={anchor}
              dominantBaseline="middle"
              className="fill-stone-600 text-[11px] font-medium"
            >
              {chartLabels[id].map((line, lineIndex, lines) => (
                <tspan
                  key={line}
                  x={value.x}
                  dy={lineIndex === 0 ? `${-(lines.length - 1) * 0.55}em` : "1.1em"}
                >
                  {line}
                </tspan>
              ))}
            </text>
          );
        })}
      </svg>
      <div
        className="radar-label-ticker mt-2 border-y border-stone-100 py-2"
        aria-label={`Category achievements: ${description}`}
        tabIndex={0}
      >
        <div className="radar-label-ticker-track">
          {[0, 1].map((copy) => (
            <div
              key={copy}
              className="radar-label-ticker-group"
              aria-hidden={copy === 1}
            >
              {tickerItems.map(({ id, label, rate }) => (
                <span
                  key={`${copy}-${id}`}
                  className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap text-xs font-medium text-stone-700"
                >
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: categoryColors[id] }}
                  />
                  {label}
                  <span className="font-semibold tabular-nums text-stone-950">
                    {rate}%
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}
