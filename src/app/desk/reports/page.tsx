import type { Metadata } from "next";
import Link from "next/link";
import { forbidden } from "next/navigation";
import { AgeChart } from "@/components/support-reports/age-chart";
import { FlowBreakdown, FlowChart } from "@/components/support-reports/flow-chart";
import { KpiCards } from "@/components/support-reports/kpi-cards";
import { PendingTable } from "@/components/support-reports/pending-table";
import { ReportControls } from "@/components/support-reports/report-controls";
import { SplitDonut } from "@/components/support-reports/split-donut";
import { TrendChart } from "@/components/support-reports/trend-chart";
import { requireUser } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";
import { loadSupportReport } from "@/lib/support-report";
import { supportReportCopy as copy } from "@/lib/support-report-copy";
import {
  parseSupportReportFilters,
  parseSupportReportTab,
  SUPPORT_RANGES,
  supportReportQuery,
  type SupportReportTab,
} from "@/lib/support-report-query";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: copy.title,
};

export default async function SupportReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  if (!can(user, "viewSupportReports")) forbidden();
  const params = await searchParams;
  const tab = parseSupportReportTab(params.tab);
  const showAll = params.pending === "all";
  const { filters, timeZone, assignees, customers, report } = await loadSupportReport(
    parseSupportReportFilters(params),
  );
  const rangeText = SUPPORT_RANGES.find((range) => range.value === filters.range)!.label;
  const tabs: Array<{ id: SupportReportTab; label: string }> = [
    { id: "overview", label: copy.overviewTab },
    { id: "open-vs-resolved", label: copy.flowTab },
  ];

  return (
    <div className="@container">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div>
          <h1 className="text-2xl font-semibold leading-9 tracking-tight text-ink">{copy.title}</h1>
          <p className="text-xs text-slate-500">
            {copy.intro} Times in {timeZone}.
          </p>
        </div>
        <ReportControls filters={filters} tab={tab} assignees={assignees} customers={customers} />
      </div>

      <nav aria-label={copy.tabsLabel} className="mt-4 flex gap-6 border-b border-slate-200">
        {tabs.map((item) => (
          <Link
            key={item.id}
            href={`/desk/reports${supportReportQuery(filters, { tab: item.id })}`}
            aria-current={tab === item.id ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 pb-2 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              tab === item.id
                ? "border-blue-500 text-ink"
                : "border-transparent text-slate-500 hover:text-ink",
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="mt-4 space-y-3">
        {tab === "overview" ? (
          <>
            <KpiCards report={report} />
            <div className="grid gap-3 @3xl:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
              <TrendChart trend={report.trend} rangeText={rangeText} />
              <SplitDonut split={report.split} rangeText={rangeText} />
            </div>
            <div className="grid gap-3 @3xl:grid-cols-2">
              <FlowChart flow={report.flow} rangeText={rangeText} />
              <AgeChart age={report.age} />
            </div>
            <PendingTable
              rows={report.pending}
              showAll={showAll}
              toggleHref={`/desk/reports${supportReportQuery(filters, showAll ? {} : { pending: "all" })}`}
            />
          </>
        ) : (
          <>
            <FlowChart flow={report.flow} rangeText={rangeText} expanded />
            <FlowBreakdown flow={report.flow} />
          </>
        )}
      </div>
    </div>
  );
}
