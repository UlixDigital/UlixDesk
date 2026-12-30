import { Card } from "@/components/support-reports/card";
import type { SupportReport } from "@/lib/support-report";
import { formatPercent, plural, supportReportCopy as copy } from "@/lib/support-report-copy";

const RADIUS = 60;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function SplitDonut({
  split,
  rangeText,
  className,
}: {
  split: SupportReport["split"];
  rangeText: string;
  className?: string;
}) {
  const rows = [
    { key: "waiting", label: copy.awaitingCustomer, value: split.waiting, color: "#f59e0b" },
    { key: "pending", label: copy.pendingAgent, value: split.pendingAgent, color: "#38bdf8" },
    { key: "resolved", label: copy.resolved, value: split.resolved, color: "#10b981" },
  ];
  const percent = (value: number) => (split.total ? (value / split.total) * 100 : 0);
  const visible = rows.filter((row) => row.value > 0);
  const gap = visible.length > 1 ? 4 : 0;
  let offset = 0;

  return (
    <Card
      title={copy.splitTitle}
      intro={`${split.total.toLocaleString("en-US")} ${plural(split.total, "ticket")} · ${rangeText}`}
      testId="split-card"
      className={className}
    >
      <div className="flex flex-1 items-center justify-center py-3">
        <div className="relative h-40 w-40">
          <svg
            role="img"
            aria-label={rows.map((row) => `${row.label}: ${row.value}`).join(", ")}
            viewBox="0 0 160 160"
            className="h-full w-full -rotate-90"
          >
            <circle cx="80" cy="80" r={RADIUS} fill="none" strokeWidth="15" className="stroke-slate-200" />
            {visible.map((row) => {
              const length = (row.value / split.total) * CIRCUMFERENCE;
              const start = offset;
              offset += length;
              return (
                <circle
                  key={row.key}
                  data-testid={`donut-${row.key}`}
                  cx="80"
                  cy="80"
                  r={RADIUS}
                  fill="none"
                  stroke={row.color}
                  strokeWidth="15"
                  strokeDasharray={`${Math.max(length - gap, 1)} ${CIRCUMFERENCE}`}
                  strokeDashoffset={-start}
                />
              );
            })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span data-testid="donut-centre" className="text-2xl font-semibold text-ink tabular-nums">
              {split.resolved.toLocaleString("en-US")}
            </span>
            <span className="text-xs text-slate-500">{copy.resolvedCentre}</span>
          </div>
        </div>
      </div>
      <ul className="space-y-2.5 text-xs">
        {rows.map((row) => (
          <li key={row.key} data-testid={`split-${row.key}`} className="flex items-center gap-2">
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: row.color }} />
            <span className="min-w-0 flex-1 text-ink">{row.label}</span>
            <span className="font-semibold text-ink tabular-nums">{row.value.toLocaleString("en-US")}</span>
            <span className="w-11 text-right text-slate-500 tabular-nums">{formatPercent(percent(row.value))}</span>
          </li>
        ))}
      </ul>
      {split.cancelled ? <p className="mt-2 text-[11px] text-slate-500">{copy.cancelledNote(split.cancelled)}</p> : null}
    </Card>
  );
}
