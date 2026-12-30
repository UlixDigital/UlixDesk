/** Copy and number formats for Support Reporting. */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const supportReportCopy = {
  title: "Support Reporting",
  intro: "Support Queue tickets only.",
  tabsLabel: "Report views",
  overviewTab: "Overview",
  flowTab: "Open vs. Resolved",
  rangeLabel: "Date range",
  assigneeLabel: "Assignee",
  customerLabel: "Customer",
  allAssignees: "All assignees",
  unassigned: "Unassigned",
  allCustomers: "All customers",
  noCustomer: "No portal customer",
  export: "Export",
  emptyRange: "No tickets were created in this range.",

  ticketVolume: "Ticket Volume",
  firstResponse: "First-Response Time",
  firstResponseTarget: "Median · Target < 4h",
  resolution: "Avg Resolution Time",
  resolutionTarget: "Target < 24h",
  reopenRate: "Reopen Rate",
  onTarget: "On target",
  overTarget: "Over target",
  previousPeriod: (days: number) => `vs previous ${days} days`,
  allTime: "All time",
  noPrevious: "No tickets in the previous period",
  reopened: (reopened: number, base: number) =>
    base ? `${reopened} of ${base} resolved ${plural(base, "ticket")} reopened` : "No resolved tickets yet",

  trendTitle: "Ticket Volume & Resolution Time Trends",
  trendIntro: (unit: "day" | "week" | "month", range: string) =>
    `${unit === "day" ? "Daily" : "Weekly"} tickets created vs average resolution time · ${range}`,
  volumeLegend: "Ticket volume",
  resolutionLegend: "Avg resolution time",
  peak: (unit: "day" | "week" | "month") => (unit === "day" ? "Peak day" : "Peak week"),
  dailyAverage: "Daily average",
  resolutionTrend: "Resolution trend",

  splitTitle: "Customer-Waiting Split",
  awaitingCustomer: "Awaiting customer reply",
  pendingAgent: "Customer replied (pending agent)",
  resolved: "Resolved",
  resolvedCentre: "resolved",
  cancelledNote: (count: number) => `${count} cancelled ${plural(count, "ticket")} not shown`,

  flowTitle: "Open vs. Resolved",
  flowIntro: (unit: "day" | "week" | "month", range: string) =>
    `${unit === "day" ? "Daily" : unit === "week" ? "Weekly" : "Monthly"} opened vs. resolved tickets · ${range}`,
  opened: "Opened",
  queueClearing: "Queue clearing",
  backlogGrowing: "Backlog growing",
  backlogSteady: "Backlog steady",
  totalOpened: "Total opened",
  totalResolved: "Total resolved",
  netChange: "Net backlog change",
  flowNote: "Cancelled tickets are left out of both sides.",
  breakdownTitle: "Period breakdown",
  breakdownIntro: "Every period in the selected range. Net is opened minus resolved.",
  periodColumn: "Period",
  datesColumn: "Dates",
  netColumn: "Net",

  ageTitle: "Ticket Age",
  ageIntro: (count: number) =>
    `${count} open ${plural(count, "ticket")} right now, grouped by time since creation`,
  atRisk: (count: number) => `${count} at SLA risk`,
  breachNote: (percent: string) =>
    `${percent} of open tickets are older than 24 hours and over the 24h resolution SLA.`,
  noBreach: "No open ticket is over the 24h resolution SLA.",
  noOpen: "No open tickets.",

  pendingTitle: "Pending Agent Reply",
  pendingIntro: "Every open ticket waiting on an agent, oldest first. Not limited by the date range.",
  pendingCount: (count: number) => `${count} ${plural(count, "ticket")}`,
  pendingEmpty: "Nothing is waiting on an agent.",
  columnTicket: "Ticket",
  columnSubject: "Subject",
  columnAge: "Age",
  columnStatus: "Status",
  columnAssignee: "Assignee",
  viewAll: "View all",
  showFewer: "Show fewer",
  slaBadge: "SLA",
  slaFirstResponse: "No customer reply within 4 hours",
  slaResolution: "Over the 24h resolution SLA",
} as const;

export function plural(count: number, word: string) {
  return count === 1 ? word : `${word}s`;
}

/** `45m`, `4h 22m`, `1d 6h`. A dash stands for no data. */
export function formatDuration(ms: number | null) {
  if (ms === null) return "—";
  if (ms < MINUTE) return "<1m";
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
  if (ms < DAY) {
    const minutes = Math.floor((ms % HOUR) / MINUTE);
    return minutes ? `${Math.floor(ms / HOUR)}h ${minutes}m` : `${Math.floor(ms / HOUR)}h`;
  }
  const hours = Math.floor((ms % DAY) / HOUR);
  return hours ? `${Math.floor(ms / DAY)}d ${hours}h` : `${Math.floor(ms / DAY)}d`;
}

/** Coarser than a duration: whole hours until a day, then days and hours. */
export function formatAge(ms: number) {
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h`;
  return formatDuration(ms);
}

export function formatPercent(value: number | null) {
  if (value === null) return "—";
  return `${Number(value.toFixed(1))}%`;
}

export function formatSigned(value: number, suffix: string) {
  const rounded = Number(value.toFixed(1));
  const sign = rounded > 0 ? "+" : rounded < 0 ? "−" : "±";
  return `${sign}${Math.abs(rounded)}${suffix}`;
}

export function formatHours(ms: number | null) {
  if (ms === null) return "—";
  return `${Number((ms / HOUR).toFixed(1))}h`;
}
