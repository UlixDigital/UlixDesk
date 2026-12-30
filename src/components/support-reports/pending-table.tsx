import Link from "next/link";
import { cardClass, Pill } from "@/components/support-reports/card";
import { cn } from "@/lib/cn";
import { deskStatusLabel } from "@/lib/desk-workflow";
import type { SupportReport } from "@/lib/support-report";
import { formatAge, supportReportCopy as copy } from "@/lib/support-report-copy";

export const PENDING_PREVIEW = 10;

export function PendingTable({
  rows,
  showAll,
  toggleHref,
}: {
  rows: SupportReport["pending"];
  showAll: boolean;
  toggleHref: string;
}) {
  const shown = showAll ? rows : rows.slice(0, PENDING_PREVIEW);
  return (
    <section aria-label={copy.pendingTitle} data-testid="pending-table" className={cn(cardClass, "overflow-hidden")}>
      <div className="flex flex-wrap items-start justify-between gap-2 px-4 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-ink">{copy.pendingTitle}</h2>
            <Pill tone="info" testId="pending-count">
              {copy.pendingCount(rows.length)}
            </Pill>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{copy.pendingIntro}</p>
        </div>
        {rows.length > PENDING_PREVIEW ? (
          <Link href={toggleHref} scroll={false} className="text-xs font-medium text-accent hover:underline">
            {showAll ? copy.showFewer : `${copy.viewAll} (${rows.length})`}
          </Link>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="border-t border-slate-200 px-4 py-8 text-center text-sm text-slate-500">{copy.pendingEmpty}</p>
      ) : (
        <div className="overflow-x-auto border-t border-slate-200">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 font-semibold">{copy.columnTicket}</th>
                <th className="w-full px-3 py-2 font-semibold">{copy.columnSubject}</th>
                <th className="px-3 py-2 font-semibold">{copy.columnAge}</th>
                <th className="px-3 py-2 font-semibold">{copy.columnStatus}</th>
                <th className="px-4 py-2 font-semibold">{copy.columnAssignee}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const breach = row.breach.firstResponse || row.breach.resolution;
                const reasons = [
                  row.breach.firstResponse ? copy.slaFirstResponse : null,
                  row.breach.resolution ? copy.slaResolution : null,
                ].filter(Boolean);
                return (
                  <tr key={row.id} data-testid="pending-row" className="border-t border-slate-200 hover:bg-primary-50/60">
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-accent">
                      <Link href={`/desk/${row.id}`} className="hover:underline">
                        {row.key}
                      </Link>
                    </td>
                    <td className="w-full max-w-0 px-3 py-3 text-ink">
                      <Link href={`/desk/${row.id}`} className="block truncate hover:underline" title={row.summary}>
                        {row.summary}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                      <span className={breach ? "font-medium text-rose-700 dark:text-rose-400" : "text-slate-600"}>
                        {formatAge(row.ageMs)}
                      </span>
                      {breach ? (
                        <span
                          data-testid="sla-badge"
                          title={reasons.join(". ")}
                          className="ml-1.5 rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-400"
                        >
                          {copy.slaBadge}
                          <span className="sr-only">: {reasons.join(". ")}</span>
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      <Pill tone="info" dot>
                        {deskStatusLabel(row.status)}
                      </Pill>
                    </td>
                    <td className={cn("whitespace-nowrap px-4 py-3", row.assigneeName ? "text-slate-600" : "text-slate-400")}>
                      {row.assigneeName ?? copy.unassigned}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
