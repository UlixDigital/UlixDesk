import { Card, Pill } from "@/components/support-reports/card";
import { cn } from "@/lib/cn";
import type { SupportReport } from "@/lib/support-report";
import { supportReportCopy as copy } from "@/lib/support-report-copy";

type Flow = SupportReport["flow"];

function netText(net: number) {
  return net === 0 ? "0" : net > 0 ? `+${net}` : `−${Math.abs(net)}`;
}

function netTone(net: number) {
  return net === 0 ? "neutral" : net < 0 ? "good" : "bad";
}

const netColor = {
  good: "text-emerald-700 dark:text-emerald-400",
  bad: "text-rose-700 dark:text-rose-400",
  neutral: "text-ink",
} as const;

export function FlowChart({
  flow,
  rangeText,
  expanded = false,
  className,
}: {
  flow: Flow;
  rangeText: string;
  expanded?: boolean;
  className?: string;
}) {
  const max = Math.max(1, ...flow.buckets.map((bucket) => Math.max(bucket.opened, bucket.resolved)));
  const showValues = flow.buckets.length <= (expanded ? 16 : 8);
  const empty = flow.totalOpened === 0 && flow.totalResolved === 0;
  const status = flow.net < 0 ? copy.queueClearing : flow.net > 0 ? copy.backlogGrowing : copy.backlogSteady;
  // A label per bar only while they fit. Past that, every few keep the axis readable.
  const labelEvery = Math.ceil(flow.buckets.length / (expanded ? 16 : 8));

  return (
    <Card
      title={copy.flowTitle}
      intro={copy.flowIntro(flow.unit, rangeText)}
      testId="flow-chart"
      className={className}
      aside={
        <Pill tone={netTone(flow.net)} dot testId="net-pill">
          {status} · {netText(flow.net)} net
        </Pill>
      }
    >
      <ul className="mt-3 flex gap-4 text-xs text-slate-500">
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-2 rounded-sm bg-blue-500" />
          {copy.opened}
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-2 rounded-sm bg-emerald-500" />
          {copy.resolved}
        </li>
      </ul>
      <div className={cn("relative mt-3 flex flex-1 items-stretch gap-1.5", expanded ? "min-h-64" : "min-h-40")}>
        {flow.buckets.map((bucket, index) => (
          <div
            key={bucket.rangeLabel}
            data-testid="flow-bucket"
            title={`${bucket.rangeLabel}: ${bucket.opened} opened, ${bucket.resolved} resolved`}
            className="flex min-w-0 flex-1 flex-col"
          >
            <div className="flex min-h-0 flex-1 items-end justify-center gap-[2px]">
              {[
                { key: "opened", value: bucket.opened, color: "bg-blue-500" },
                { key: "resolved", value: bucket.resolved, color: "bg-emerald-500" },
              ].map((bar) => (
                <div key={bar.key} className="flex h-full w-[38%] max-w-5 flex-col justify-end">
                  {showValues && !empty ? (
                    <span className="mb-0.5 text-center text-[10px] leading-3 text-slate-500 tabular-nums">
                      {bar.value}
                    </span>
                  ) : null}
                  <span
                    data-testid={`flow-${bar.key}`}
                    className={cn("block rounded-t-[3px]", bar.color)}
                    style={{ height: `${(bar.value / max) * 85}%` }}
                  />
                </div>
              ))}
            </div>
            <span className="mt-1.5 h-4 overflow-visible whitespace-nowrap text-center text-[10px] text-slate-500">
              {index % labelEvery === 0 ? bucket.label : ""}
            </span>
          </div>
        ))}
        {empty ? (
          <p className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
            {copy.emptyRange}
          </p>
        ) : null}
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-slate-200 pt-3">
        <Total label={copy.totalOpened} testId="total-opened">
          {flow.totalOpened.toLocaleString("en-US")}
        </Total>
        <Total label={copy.totalResolved} testId="total-resolved" className="text-emerald-700 dark:text-emerald-400">
          {flow.totalResolved.toLocaleString("en-US")}
        </Total>
        <Total label={copy.netChange} testId="total-net" className={netColor[netTone(flow.net)]}>
          {netText(flow.net)}
        </Total>
      </dl>
      <p className="mt-2 text-[11px] text-slate-500">{copy.flowNote}</p>
    </Card>
  );
}

function Total({
  label,
  testId,
  className,
  children,
}: {
  label: string;
  testId: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div data-testid={testId}>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className={cn("text-base font-semibold tabular-nums text-ink", className)}>{children}</dd>
    </div>
  );
}

export function FlowBreakdown({ flow }: { flow: Flow }) {
  return (
    <Card title={copy.breakdownTitle} intro={copy.breakdownIntro} testId="flow-breakdown">
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="py-2 pr-3 font-semibold">{copy.periodColumn}</th>
              <th className="px-3 py-2 font-semibold">{copy.datesColumn}</th>
              <th className="px-3 py-2 text-right font-semibold">{copy.opened}</th>
              <th className="px-3 py-2 text-right font-semibold">{copy.resolved}</th>
              <th className="py-2 pl-3 text-right font-semibold">{copy.netColumn}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {flow.buckets.map((bucket) => (
              <tr key={bucket.rangeLabel} className="border-b border-slate-200 last:border-0">
                <td className="py-2 pr-3 font-medium text-ink">{bucket.label}</td>
                <td className="px-3 py-2 text-slate-500">{bucket.rangeLabel}</td>
                <td className="px-3 py-2 text-right text-ink">{bucket.opened}</td>
                <td className="px-3 py-2 text-right text-ink">{bucket.resolved}</td>
                <td className={cn("py-2 pl-3 text-right font-medium", netColor[netTone(bucket.net)])}>
                  {netText(bucket.net)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
