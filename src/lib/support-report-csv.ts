import { toCsv } from "@/lib/csv";
import { deskStatusLabel, deskTicketKey } from "@/lib/desk-workflow";
import {
  firstResponseSla,
  resolutionSla,
  type LoadedSupportReport,
  type ReportTicket,
  type SlaState,
} from "@/lib/support-report";
import { formatDuration, formatPercent, supportReportCopy as copy } from "@/lib/support-report-copy";
import { SUPPORT_RANGES } from "@/lib/support-report-query";
import { zonedParts } from "@/lib/time-zone";

const HOUR = 3_600_000;

const slaLabel: Record<SlaState, string> = {
  met: "Met",
  breached: "Breached",
  pending: "Pending",
  none: "",
};

function hours(from: Date, to: Date | null) {
  return to ? (Math.max(0, to.getTime() - from.getTime()) / HOUR).toFixed(2) : "";
}

/** Tickets that feed any figure in the report: active in the range, or open now. */
export function exportedTickets(loaded: LoadedSupportReport) {
  const { from, to } = loaded.report.window;
  const inRange = (date: Date | null) => date !== null && date >= from && date < to;
  return loaded.tickets.filter(
    (ticket) =>
      inRange(ticket.createdAt) ||
      inRange(ticket.firstRespondedAt) ||
      inRange(ticket.resolvedAt) ||
      inRange(ticket.reopenedAt) ||
      (ticket.status !== "COMPLETED" && ticket.status !== "CANCELLED"),
  );
}

export function supportReportCsv(loaded: LoadedSupportReport) {
  const { report, filters, timeZone, now } = loaded;
  const stamp = (date: Date | null) => {
    if (!date) return "";
    const parts = zonedParts(date, timeZone);
    return `${parts.date} ${parts.time}`;
  };
  const range = SUPPORT_RANGES.find((item) => item.value === filters.range)!.label;
  const assignee =
    filters.assigneeId === "unassigned"
      ? copy.unassigned
      : (loaded.assignees.find((item) => item.id === filters.assigneeId)?.label ?? copy.allAssignees);
  const customer =
    filters.customerId === "none"
      ? copy.noCustomer
      : (loaded.customers.find((item) => item.id === filters.customerId)?.label ?? copy.allCustomers);
  const { split, flow, age, reopen } = report;
  // Words rather than a minus sign, which a spreadsheet would read as a formula.
  const netChange =
    flow.net === 0 ? "No change" : flow.net > 0 ? `Grew by ${flow.net}` : `Shrank by ${Math.abs(flow.net)}`;

  const summary: string[][] = [
    ["Support Reporting", range],
    ["From", report.startDay],
    ["To", report.endDay],
    ["Time zone", timeZone],
    ["Generated", stamp(now)],
    [copy.assigneeLabel, assignee],
    [copy.customerLabel, customer],
    [],
    ["Metric", "Value"],
    [copy.ticketVolume, String(report.volume.value)],
    ["Ticket Volume (previous period)", report.volume.previous === null ? "" : String(report.volume.previous)],
    ["Median first-response time", formatDuration(report.firstResponse.medianMs)],
    ["Average resolution time", formatDuration(report.resolution.averageMs)],
    [copy.reopenRate, formatPercent(reopen.rate === null ? null : reopen.rate * 100)],
    ["Reopened tickets", String(reopen.reopened)],
    [copy.awaitingCustomer, String(split.waiting)],
    [copy.pendingAgent, String(split.pendingAgent)],
    [copy.resolved, String(split.resolved)],
    [copy.totalOpened, String(flow.totalOpened)],
    [copy.totalResolved, String(flow.totalResolved)],
    [copy.netChange, netChange],
    ["Open tickets now", String(age.open)],
    ["Open tickets over the 24h resolution SLA", String(age.atRisk)],
    ...age.buckets.map((bucket) => [`Open tickets aged ${bucket.label}`, String(bucket.count)]),
    [],
    [copy.periodColumn, copy.datesColumn, copy.opened, copy.resolved],
    ...flow.buckets.map((bucket) => [
      bucket.label,
      bucket.rangeLabel,
      String(bucket.opened),
      String(bucket.resolved),
    ]),
    [],
  ];

  const detail: string[][] = [
    [
      "Ticket",
      "Subject",
      "Status",
      "Assignee",
      "Customer",
      "Created",
      "First response",
      "Resolved",
      "Reopened count",
      "First-response hours",
      "Resolution hours",
      "First-response SLA (< 4h)",
      "Resolution SLA (< 24h)",
    ],
    ...exportedTickets(loaded).map((ticket: ReportTicket) => [
      deskTicketKey(ticket.ticketNumber),
      ticket.summary,
      deskStatusLabel(ticket.status),
      ticket.assigneeName ?? copy.unassigned,
      ticket.customerName ?? "",
      stamp(ticket.createdAt),
      stamp(ticket.firstRespondedAt),
      stamp(ticket.resolvedAt),
      String(ticket.reopenedCount),
      hours(ticket.createdAt, ticket.firstRespondedAt),
      hours(ticket.createdAt, ticket.resolvedAt),
      slaLabel[firstResponseSla(ticket, now)],
      slaLabel[resolutionSla(ticket, now)],
    ]),
  ];

  return toCsv([...summary, ...detail]);
}
