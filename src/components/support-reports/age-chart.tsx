import { Card, Pill } from "@/components/support-reports/card";
import { cn } from "@/lib/cn";
import type { SupportReport } from "@/lib/support-report";
import { formatPercent, supportReportCopy as copy } from "@/lib/support-report-copy";

export function AgeChart({ age, className }: { age: SupportReport["age"]; className?: string }) {
  const max = Math.max(1, ...age.buckets.map((bucket) => bucket.count));
  return (
    <Card
      title={copy.ageTitle}
      intro={copy.ageIntro(age.open)}
      testId="age-chart"
      className={className}
      aside={
        <Pill tone={age.atRisk ? "bad" : "good"} dot testId="risk-pill">
          {copy.atRisk(age.atRisk)}
        </Pill>
      }
    >
      <ul className="mt-4 grid min-h-48 flex-1 grid-cols-5 gap-3">
        {age.buckets.map((bucket) => (
          <li
            key={bucket.key}
            data-testid={`age-${bucket.key}`}
            data-breach={bucket.breach}
            aria-label={`${bucket.label}: ${bucket.count}`}
            className="flex flex-col items-center gap-1.5"
          >
            <span
              data-testid="age-count"
              className={cn(
                "text-xs font-semibold tabular-nums",
                bucket.breach && bucket.count ? "text-rose-700 dark:text-rose-400" : "text-ink",
              )}
            >
              {bucket.count}
            </span>
            <span className="flex w-full max-w-10 flex-1 items-end overflow-hidden rounded-md bg-slate-500/10">
              <span
                className={cn("block w-full rounded-md", bucket.breach ? "bg-rose-500" : "bg-blue-500")}
                style={{ height: `${(bucket.count / max) * 100}%` }}
              />
            </span>
            <span
              className={cn(
                "text-[11px]",
                bucket.breach ? "font-medium text-rose-700 dark:text-rose-400" : "text-slate-500",
              )}
            >
              {bucket.label}
            </span>
          </li>
        ))}
      </ul>
      <p
        data-testid="breach-callout"
        className={cn(
          "mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-xs",
          age.atRisk
            ? "bg-rose-500/10 text-rose-800 dark:text-rose-300"
            : "bg-slate-500/10 text-slate-600",
        )}
      >
        <span aria-hidden className={cn("mt-1 h-1.5 w-1.5 shrink-0 rounded-full", age.atRisk ? "bg-rose-500" : "bg-slate-400")} />
        {!age.open ? copy.noOpen : age.atRisk ? copy.breachNote(formatPercent(age.atRiskPercent)) : copy.noBreach}
      </p>
    </Card>
  );
}
