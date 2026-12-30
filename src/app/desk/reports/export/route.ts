import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { loadSupportReport } from "@/lib/support-report";
import { supportReportCsv } from "@/lib/support-report-csv";
import { parseSupportReportFilters } from "@/lib/support-report-query";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const actor = await requireUser();
  if (!can(actor, "viewSupportReports")) {
    return new Response("You don't have access to Support Reporting.", {
      status: 403,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
  const loaded = await loadSupportReport(parseSupportReportFilters(new URL(request.url).searchParams));
  const filename = `support-report-${loaded.filters.range}-${loaded.report.endDay}.csv`;
  // The byte order mark makes Excel read the dashes and dots as UTF-8.
  return new Response(`\uFEFF${supportReportCsv(loaded)}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
