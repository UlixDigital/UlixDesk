import { Card } from "@/components/support-reports/card";
import { axisMax } from "@/components/support-reports/chart-scale";
import type { SupportReport } from "@/lib/support-report";
import {
  formatDuration,
  formatHours,
  plural,
  supportReportCopy as copy,
} from "@/lib/support-report-copy";

const HOUR = 3_600_000;
const TICKS = [4, 3, 2, 1, 0];

function labelIndexes(count: number) {
  if (count <= 8) return Array.from({ length: count }, (_, index) => index);
  const step = (count - 1) / 4;
  return [0, 1, 2, 3, 4].map((index) => Math.round(index * step));
}

export function TrendChart({
  trend,
  rangeText,
  className,
}: {
  trend: SupportReport["trend"];
  rangeText: string;
  className?: string;
}) {
  const points = trend.points;
  const count = points.length;
  const maxTickets = axisMax(Math.max(0, ...points.map((point) => point.created)));
  const maxHours = axisMax(Math.max(0, ...points.map((point) => (point.resolutionMs ?? 0) / HOUR)));
  const hasData = points.some((point) => point.created > 0 || point.resolutionMs !== null);
  const x = (index: number) => ((index + 0.5) / count) * 100;
  const y = (ms: number) => 100 - (ms / HOUR / maxHours) * 100;

  const segments: string[][] = [[]];
  points.forEach((point, index) => {
    if (point.resolutionMs === null) {
      if (segments[segments.length - 1].length) segments.push([]);
      return;
    }
    segments[segments.length - 1].push(`${x(index)},${y(point.resolutionMs)}`);
  });
  // Days with no resolutions leave gaps, so a lone point needs its dot to be visible.
  const showDot = (index: number) =>
    count <= 45 || (points[index - 1]?.resolutionMs == null && points[index + 1]?.resolutionMs == null);

  const { fromMs, toMs } = trend.resolutionTrend;
  const average = Number(trend.dailyAverage.toFixed(1));

  return (
    <Card
      title={copy.trendTitle}
      intro={copy.trendIntro(trend.unit, rangeText)}
      testId="trend-chart"
      className={className}
      aside={
        <ul className="flex items-center gap-3 text-xs text-slate-500">
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-2 w-2 rounded-sm bg-blue-500" />
            {copy.volumeLegend}
          </li>
          <li className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-3 rounded bg-amber-500" />
            {copy.resolutionLegend}
          </li>
        </ul>
      }
    >
      <div
        role="img"
        aria-label={`${copy.trendTitle}: ${points.reduce((sum, point) => sum + point.created, 0)} tickets`}
        className="mt-4 grid flex-1 grid-cols-[1.75rem_minmax(0,1fr)_2rem] grid-rows-[minmax(11rem,1fr)_auto] gap-x-2 text-[10px] text-slate-500 tabular-nums"
      >
        <div className="relative">
          {TICKS.map((tick) => (
            <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${(4 - tick) * 25}%` }}>
              {(maxTickets / 4) * tick}
            </span>
          ))}
        </div>
        <div className="relative">
          {TICKS.map((tick) => (
            <span
              key={tick}
              aria-hidden
              className="absolute inset-x-0 border-t border-slate-200/70"
              style={{ top: `${(4 - tick) * 25}%` }}
            />
          ))}
          <div className="absolute inset-0 flex items-end">
            {points.map((point) => (
              <div
                key={point.rangeLabel}
                data-testid="trend-column"
                title={`${point.rangeLabel}: ${point.created} ${plural(point.created, "ticket")} · avg resolution ${formatDuration(point.resolutionMs)}`}
                className="flex h-full min-w-0 flex-1 items-end justify-center hover:bg-slate-500/5"
              >
                <span
                  className="w-[62%] max-w-7 rounded-t-[3px] bg-blue-500"
                  style={{ height: `${(point.created / maxTickets) * 100}%` }}
                />
              </div>
            ))}
          </div>
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {segments
              .filter((segment) => segment.length > 1)
              .map((segment) => (
                <polyline
                  key={segment[0]}
                  points={segment.join(" ")}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
          </svg>
          {points.map((point, index) =>
            point.resolutionMs !== null && showDot(index) ? (
              <span
                key={point.rangeLabel}
                aria-hidden
                data-testid="trend-dot"
                className="pointer-events-none absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-amber-500 bg-surface"
                style={{ left: `${x(index)}%`, top: `${y(point.resolutionMs)}%` }}
              />
            ) : null,
          )}
          {hasData ? null : (
            <p className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">{copy.emptyRange}</p>
          )}
        </div>
        <div className="relative">
          {TICKS.map((tick) => (
            <span key={tick} className="absolute left-0 -translate-y-1/2" style={{ top: `${(4 - tick) * 25}%` }}>
              {(maxHours / 4) * tick}h
            </span>
          ))}
        </div>
        <div />
        <div className="relative mt-1.5 h-4">
          {labelIndexes(count).map((index) => (
            <span
              key={index}
              className="absolute -translate-x-1/2 whitespace-nowrap"
              style={{ left: `clamp(1.25rem, ${x(index)}%, calc(100% - 1.25rem))` }}
            >
              {points[index].label}
            </span>
          ))}
        </div>
        <div />
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-200 pt-3 text-xs">
        <Summary label={copy.peak(trend.unit)} testId="trend-peak">
          {trend.peak ? `${trend.peak.label} · ${trend.peak.count} ${plural(trend.peak.count, "ticket")}` : "—"}
        </Summary>
        <Summary label={copy.dailyAverage} testId="trend-average">
          {average} {plural(average, "ticket")}
        </Summary>
        <Summary label={copy.resolutionTrend} testId="trend-resolution">
          {fromMs === null || toMs === null ? "—" : `${formatHours(fromMs)} → ${formatHours(toMs)}`}
        </Summary>
      </dl>
    </Card>
  );
}

function Summary({ label, testId, children }: { label: string; testId: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-1.5" data-testid={testId}>
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-semibold text-ink tabular-nums">{children}</dd>
    </div>
  );
}
