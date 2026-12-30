import type { ReactNode } from "react";
import { CheckCircleIcon, ReopenIcon, StopwatchIcon, TicketIcon } from "@/components/icons";
import { cardClass, Pill, type PillTone } from "@/components/support-reports/card";
import { cn } from "@/lib/cn";
import { FIRST_RESPONSE_TARGET_MS, RESOLUTION_TARGET_MS, type SupportReport } from "@/lib/support-report";
import {
  formatDuration,
  formatPercent,
  formatSigned,
  supportReportCopy as copy,
} from "@/lib/support-report-copy";

/** For times and reopen rate, a fall is an improvement. */
function lowerIsBetter(delta: number): PillTone {
  if (delta < 0) return "good";
  return delta > 0 ? "bad" : "neutral";
}

export function KpiCards({ report }: { report: SupportReport }) {
  const { volume, firstResponse, resolution, reopen } = report;
  const comparison = report.hasPrevious ? copy.previousPeriod(report.days) : copy.allTime;

  return (
    <div className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
      <Kpi
        testId="kpi-volume"
        label={copy.ticketVolume}
        icon={<TicketIcon className="h-4 w-4" />}
        iconClass="bg-blue-500/10 text-blue-600 dark:text-blue-400"
        value={volume.value.toLocaleString("en-US")}
        delta={
          volume.deltaPercent === null ? null : (
            <Pill tone="info" testId="delta">
              {formatSigned(volume.deltaPercent, "%")}
            </Pill>
          )
        }
      >
        <p>{report.hasPrevious && volume.previous === 0 ? copy.noPrevious : comparison}</p>
      </Kpi>
      <Kpi
        testId="kpi-first-response"
        label={copy.firstResponse}
        icon={<StopwatchIcon className="h-4 w-4" />}
        iconClass="bg-sky-500/10 text-sky-600 dark:text-sky-400"
        value={formatDuration(firstResponse.medianMs)}
        delta={<Delta percent={firstResponse.deltaPercent} />}
      >
        <p>{copy.firstResponseTarget}</p>
        <TargetStatus value={firstResponse.medianMs} target={FIRST_RESPONSE_TARGET_MS} />
      </Kpi>
      <Kpi
        testId="kpi-resolution"
        label={copy.resolution}
        icon={<CheckCircleIcon className="h-4 w-4" />}
        iconClass="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
        value={formatDuration(resolution.averageMs)}
        delta={<Delta percent={resolution.deltaPercent} />}
      >
        <p>
          {copy.resolutionTarget} · {comparison}
        </p>
        <TargetStatus value={resolution.averageMs} target={RESOLUTION_TARGET_MS} />
      </Kpi>
      <Kpi
        testId="kpi-reopen"
        label={copy.reopenRate}
        icon={<ReopenIcon className="h-4 w-4" />}
        iconClass="bg-amber-500/10 text-amber-600 dark:text-amber-400"
        value={formatPercent(reopen.rate === null ? null : reopen.rate * 100)}
        delta={
          reopen.deltaPoints === null ? null : (
            <Pill tone={lowerIsBetter(reopen.deltaPoints)} testId="delta">
              {formatSigned(reopen.deltaPoints, " pts")}
            </Pill>
          )
        }
      >
        <p>{copy.reopened(reopen.reopened, reopen.base)}</p>
      </Kpi>
    </div>
  );
}

function Delta({ percent }: { percent: number | null }) {
  if (percent === null) return null;
  return (
    <Pill tone={lowerIsBetter(percent)} testId="delta">
      {formatSigned(percent, "%")}
    </Pill>
  );
}

function TargetStatus({ value, target }: { value: number | null; target: number }) {
  if (value === null) return null;
  const on = value < target;
  return (
    <p
      data-testid="target-status"
      className={cn(
        "font-medium",
        on ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400",
      )}
    >
      {on ? copy.onTarget : copy.overTarget}
    </p>
  );
}

function Kpi({
  testId,
  label,
  icon,
  iconClass,
  value,
  delta,
  children,
}: {
  testId: string;
  label: string;
  icon: ReactNode;
  iconClass: string;
  value: string;
  delta: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={label} data-testid={testId} className={cn(cardClass, "p-4")}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="text-sm text-slate-500">{label}</h2>
        <span aria-hidden className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", iconClass)}>
          {icon}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <p data-testid="kpi-value" className="text-[1.75rem] font-semibold leading-9 tracking-tight text-ink tabular-nums">
          {value}
        </p>
        {delta}
      </div>
      <div className="mt-1.5 space-y-0.5 text-xs text-slate-500">{children}</div>
    </section>
  );
}
