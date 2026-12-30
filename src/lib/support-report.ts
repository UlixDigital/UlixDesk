/**
 * Support Reporting over Desk tickets only. Project board to-dos and Planner
 * cards are never read here.
 */
import type { Prisma } from "@prisma/client";
import { getWorkspaceTimeZone } from "@/lib/bill-rates";
import { prisma } from "@/lib/db";
import { deskTicketKey, type DeskTicketStatus } from "@/lib/desk-workflow";
import { SUPPORT_RANGES, type SupportRange, type SupportReportFilters } from "@/lib/support-report-query";
import { addCalendarDays, addCalendarMonths, formatCivilDate, todayInTimeZone, zonedDayStart } from "@/lib/time-zone";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const FIRST_RESPONSE_TARGET_MS = 4 * HOUR;
export const RESOLUTION_TARGET_MS = 24 * HOUR;

export type ReportTicket = {
  id: string;
  ticketNumber: number;
  summary: string;
  status: DeskTicketStatus;
  createdAt: Date;
  firstRespondedAt: Date | null;
  resolvedAt: Date | null;
  reopenedAt: Date | null;
  reopenedCount: number;
  assigneeName: string | null;
  customerName: string | null;
};

export type BucketUnit = "day" | "week" | "month";

export type TimeBucket = {
  label: string;
  rangeLabel: string;
  from: Date;
  to: Date;
};

export const AGE_BUCKETS = [
  { key: "lt4h", label: "< 4h", breach: false },
  { key: "4-24h", label: "4–24h", breach: false },
  { key: "1-3d", label: "1–3d", breach: true },
  { key: "3-7d", label: "3–7d", breach: true },
  { key: "7d+", label: "7d+", breach: true },
] as const;

export type AgeBucketKey = (typeof AGE_BUCKETS)[number]["key"];

export function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function average(values: number[]) {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/** Percentage change. Null when there is nothing to compare against. */
export function percentChange(current: number | null, previous: number | null) {
  if (current === null || previous === null || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export function ageBucketKey(ageMs: number): AgeBucketKey {
  if (ageMs < 4 * HOUR) return "lt4h";
  if (ageMs <= RESOLUTION_TARGET_MS) return "4-24h";
  if (ageMs <= 3 * DAY) return "1-3d";
  if (ageMs <= 7 * DAY) return "3-7d";
  return "7d+";
}

export function isOpenTicket(ticket: Pick<ReportTicket, "status">) {
  return ticket.status !== "COMPLETED" && ticket.status !== "CANCELLED";
}

export type SlaState = "met" | "breached" | "pending" | "none";

/**
 * A missing first response breaches once the ticket is over 4 hours old.
 * Cancelled tickets without a response are left out of the SLA.
 */
export function firstResponseSla(ticket: ReportTicket, now: Date): SlaState {
  if (ticket.firstRespondedAt) {
    return ticket.firstRespondedAt.getTime() - ticket.createdAt.getTime() < FIRST_RESPONSE_TARGET_MS
      ? "met"
      : "breached";
  }
  if (!isOpenTicket(ticket)) return "none";
  return now.getTime() - ticket.createdAt.getTime() > FIRST_RESPONSE_TARGET_MS ? "breached" : "pending";
}

export function resolutionSla(ticket: ReportTicket, now: Date): SlaState {
  if (ticket.status === "CANCELLED") return "none";
  if (ticket.status === "COMPLETED") {
    if (!ticket.resolvedAt) return "none";
    return ticket.resolvedAt.getTime() - ticket.createdAt.getTime() < RESOLUTION_TARGET_MS ? "met" : "breached";
  }
  return now.getTime() - ticket.createdAt.getTime() > RESOLUTION_TARGET_MS ? "breached" : "pending";
}

/** Whether an open ticket waiting on the team carries the SLA badge. */
export function pendingSlaBreach(ticket: ReportTicket, now: Date) {
  const age = now.getTime() - ticket.createdAt.getTime();
  return {
    firstResponse: !ticket.firstRespondedAt && age > FIRST_RESPONSE_TARGET_MS,
    resolution: age > RESOLUTION_TARGET_MS,
  };
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

const shortDay = (date: string) => formatCivilDate(date, { month: "short", day: "numeric" });

export function makeBuckets(startDay: string, endDay: string, unit: BucketUnit, timeZone: string): TimeBucket[] {
  const buckets: TimeBucket[] = [];
  let cursor = startDay;
  while (cursor <= endDay) {
    let next: string;
    if (unit === "day") next = addCalendarDays(cursor, 1);
    else if (unit === "week") next = addCalendarDays(cursor, 7);
    else next = addCalendarMonths(`${cursor.slice(0, 8)}01`, 1);
    const last = addCalendarDays(next, -1) < endDay ? addCalendarDays(next, -1) : endDay;
    const rangeLabel = cursor === last ? shortDay(cursor) : `${shortDay(cursor)} – ${shortDay(last)}`;
    buckets.push({
      label:
        unit === "day"
          ? shortDay(cursor)
          : unit === "week"
            ? `Wk ${buckets.length + 1}`
            : formatCivilDate(cursor, { month: "short", year: "2-digit" }),
      rangeLabel,
      from: zonedDayStart(cursor, timeZone),
      to: zonedDayStart(addCalendarDays(last, 1), timeZone),
    });
    cursor = next;
  }
  return buckets;
}

/** Index of the bucket holding `instant`, or -1. Buckets are sorted and contiguous. */
function bucketIndex(buckets: TimeBucket[], instant: Date) {
  const value = instant.getTime();
  let low = 0;
  let high = buckets.length - 1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (value < buckets[middle].from.getTime()) high = middle - 1;
    else if (value >= buckets[middle].to.getTime()) low = middle + 1;
    else return middle;
  }
  return -1;
}

type Window = { from: Date; to: Date };

const within = (instant: Date | null, window: Window) =>
  instant !== null && instant >= window.from && instant < window.to;

const elapsed = (from: Date, to: Date) => Math.max(0, to.getTime() - from.getTime());

function windowMetrics(tickets: ReportTicket[], window: Window) {
  const created = tickets.filter((ticket) => within(ticket.createdAt, window));
  const responseTimes = tickets
    .filter((ticket) => within(ticket.firstRespondedAt, window))
    .map((ticket) => elapsed(ticket.createdAt, ticket.firstRespondedAt!));
  const resolutionTimes = tickets
    .filter((ticket) => within(ticket.resolvedAt, window))
    .map((ticket) => elapsed(ticket.createdAt, ticket.resolvedAt!));
  const reopened = tickets.filter((ticket) => within(ticket.reopenedAt, window));
  // Every ticket that reached Completed in the window, including those reopened since.
  const reopenBase = tickets.filter(
    (ticket) => within(ticket.resolvedAt, window) || within(ticket.reopenedAt, window),
  );
  return {
    volume: created.length,
    created,
    firstResponseMs: median(responseTimes),
    firstResponseCount: responseTimes.length,
    resolutionMs: average(resolutionTimes),
    resolutionCount: resolutionTimes.length,
    reopened: reopened.length,
    reopenBase: reopenBase.length,
    reopenRate: reopenBase.length ? reopened.length / reopenBase.length : null,
  };
}

export function buildSupportReport(
  tickets: ReportTicket[],
  options: { range: SupportRange; now: Date; timeZone: string },
) {
  const { range, now, timeZone } = options;
  const today = todayInTimeZone(timeZone, now);
  const rangeDays = SUPPORT_RANGES.find((item) => item.value === range)!.days;

  let startDay = rangeDays ? addCalendarDays(today, -(rangeDays - 1)) : today;
  if (!rangeDays && tickets.length) {
    const earliest = tickets.reduce((min, ticket) => (ticket.createdAt < min ? ticket.createdAt : min), now);
    startDay = todayInTimeZone(timeZone, earliest);
  }
  const days = Math.max(1, daysBetween(startDay, today) + 1);
  const window = { from: zonedDayStart(startDay, timeZone), to: zonedDayStart(addCalendarDays(today, 1), timeZone) };
  const previousWindow = rangeDays
    ? { from: zonedDayStart(addCalendarDays(startDay, -rangeDays), timeZone), to: window.from }
    : null;

  const current = windowMetrics(tickets, window);
  const previous = previousWindow ? windowMetrics(tickets, previousWindow) : null;

  const trendUnit: BucketUnit = days <= 120 ? "day" : "week";
  const trendBuckets = makeBuckets(startDay, today, trendUnit, timeZone);
  const created = trendBuckets.map(() => 0);
  const resolutions = trendBuckets.map(() => [] as number[]);
  for (const ticket of tickets) {
    const createdIn = bucketIndex(trendBuckets, ticket.createdAt);
    if (createdIn >= 0) created[createdIn] += 1;
    if (!ticket.resolvedAt) continue;
    const resolvedIn = bucketIndex(trendBuckets, ticket.resolvedAt);
    if (resolvedIn >= 0) resolutions[resolvedIn].push(elapsed(ticket.createdAt, ticket.resolvedAt));
  }
  const trend = trendBuckets.map((bucket, index) => ({
    label: bucket.label,
    rangeLabel: bucket.rangeLabel,
    created: created[index],
    resolutionMs: average(resolutions[index]),
  }));
  const peak = trend.reduce<{ label: string; rangeLabel: string; count: number } | null>(
    (best, bucket) =>
      bucket.created > 0 && (!best || bucket.created >= best.count)
        ? { label: bucket.label, rangeLabel: bucket.rangeLabel, count: bucket.created }
        : best,
    null,
  );
  let resolutionTrend: { fromMs: number | null; toMs: number | null } = { fromMs: null, toMs: null };
  if (days > 1) {
    const middle = zonedDayStart(addCalendarDays(startDay, Math.floor(days / 2)), timeZone);
    resolutionTrend = {
      fromMs: windowMetrics(tickets, { from: window.from, to: middle }).resolutionMs,
      toMs: windowMetrics(tickets, { from: middle, to: window.to }).resolutionMs,
    };
  }

  const cohort = current.created;
  const waiting = cohort.filter((ticket) => ticket.status === "WAITING_FOR_CUSTOMER").length;
  const resolved = cohort.filter((ticket) => ticket.status === "COMPLETED").length;
  const cancelled = cohort.filter((ticket) => ticket.status === "CANCELLED").length;
  const split = {
    waiting,
    pendingAgent: cohort.length - waiting - resolved - cancelled,
    resolved,
    cancelled,
    total: cohort.length - cancelled,
  };

  const flowUnit: BucketUnit = days <= 7 ? "day" : days <= 182 ? "week" : "month";
  const flowBuckets = makeBuckets(startDay, today, flowUnit, timeZone);
  const opened = flowBuckets.map(() => 0);
  const closed = flowBuckets.map(() => 0);
  for (const ticket of tickets) {
    // Cancelled tickets leave the queue without being resolved, so they would inflate the backlog.
    const openedIn = ticket.status === "CANCELLED" ? -1 : bucketIndex(flowBuckets, ticket.createdAt);
    if (openedIn >= 0) opened[openedIn] += 1;
    const closedIn = ticket.resolvedAt ? bucketIndex(flowBuckets, ticket.resolvedAt) : -1;
    if (closedIn >= 0) closed[closedIn] += 1;
  }
  const totalOpened = opened.reduce((sum, value) => sum + value, 0);
  const totalResolved = closed.reduce((sum, value) => sum + value, 0);
  const flow = {
    unit: flowUnit,
    buckets: flowBuckets.map((bucket, index) => ({
      label: bucket.label,
      rangeLabel: bucket.rangeLabel,
      opened: opened[index],
      resolved: closed[index],
      net: opened[index] - closed[index],
    })),
    totalOpened,
    totalResolved,
    net: totalOpened - totalResolved,
  };

  // Ticket age and the pending queue describe the backlog right now, whatever the date range.
  const openTickets = tickets.filter(isOpenTicket);
  const ages = openTickets.map((ticket) => elapsed(ticket.createdAt, now));
  const buckets = AGE_BUCKETS.map((bucket) => ({
    ...bucket,
    count: ages.filter((age) => ageBucketKey(age) === bucket.key).length,
  }));
  const atRisk = buckets.reduce((sum, bucket) => sum + (bucket.breach ? bucket.count : 0), 0);
  const age = {
    buckets,
    open: openTickets.length,
    atRisk,
    atRiskPercent: openTickets.length ? (atRisk / openTickets.length) * 100 : null,
  };

  const pending = openTickets
    .filter((ticket) => ticket.status !== "WAITING_FOR_CUSTOMER")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.ticketNumber - b.ticketNumber)
    .map((ticket) => ({
      id: ticket.id,
      key: deskTicketKey(ticket.ticketNumber),
      summary: ticket.summary,
      status: ticket.status,
      assigneeName: ticket.assigneeName,
      ageMs: elapsed(ticket.createdAt, now),
      breach: pendingSlaBreach(ticket, now),
    }));

  return {
    days,
    startDay,
    endDay: today,
    window,
    hasPrevious: previousWindow !== null,
    volume: {
      value: current.volume,
      previous: previous?.volume ?? null,
      deltaPercent: percentChange(current.volume, previous?.volume ?? null),
    },
    firstResponse: {
      medianMs: current.firstResponseMs,
      count: current.firstResponseCount,
      previousMs: previous?.firstResponseMs ?? null,
      deltaPercent: percentChange(current.firstResponseMs, previous?.firstResponseMs ?? null),
    },
    resolution: {
      averageMs: current.resolutionMs,
      count: current.resolutionCount,
      previousMs: previous?.resolutionMs ?? null,
      deltaPercent: percentChange(current.resolutionMs, previous?.resolutionMs ?? null),
    },
    reopen: {
      rate: current.reopenRate,
      reopened: current.reopened,
      base: current.reopenBase,
      previousRate: previous?.reopenRate ?? null,
      deltaPoints:
        current.reopenRate !== null && previous && previous.reopenRate !== null
          ? (current.reopenRate - previous.reopenRate) * 100
          : null,
    },
    trend: { unit: trendUnit, points: trend, peak, dailyAverage: current.volume / days, resolutionTrend },
    split,
    flow,
    age,
    pending,
  };
}

export type SupportReport = ReturnType<typeof buildSupportReport>;

function ticketWhere(filters: SupportReportFilters): Prisma.DeskTicketWhereInput {
  const where: Prisma.DeskTicketWhereInput = {};
  if (filters.assigneeId === "unassigned") where.assigneeId = null;
  else if (filters.assigneeId) where.assigneeId = filters.assigneeId;
  if (filters.customerId === "none") where.customerId = null;
  else if (filters.customerId) where.customerId = filters.customerId;
  return where;
}

async function listFilterOptions() {
  const [assignees, customers] = await Promise.all([
    prisma.user.findMany({
      where: { OR: [{ deactivatedAt: null }, { deskTicketsAssigned: { some: {} } }] },
      orderBy: [{ name: "asc" }, { email: "asc" }],
      select: { id: true, name: true, deactivatedAt: true },
    }),
    prisma.deskCustomer.findMany({
      where: { tickets: { some: {} } },
      orderBy: [{ name: "asc" }, { email: "asc" }],
      select: { id: true, name: true, company: true },
    }),
  ]);
  return {
    assignees: assignees.map((user) => ({
      id: user.id,
      label: user.deactivatedAt ? `${user.name} (deactivated)` : user.name,
    })),
    customers: customers.map((customer) => ({
      id: customer.id,
      label: customer.company ? `${customer.name} · ${customer.company}` : customer.name,
    })),
  };
}

export async function loadSupportReport(requested: SupportReportFilters, now = new Date()) {
  const [timeZone, options] = await Promise.all([getWorkspaceTimeZone(), listFilterOptions()]);
  // An unknown id would empty the report while the control still read "All".
  const known = (id: string, list: Array<{ id: string }>, special: string) =>
    id === special || list.some((item) => item.id === id) ? id : "";
  const filters: SupportReportFilters = {
    range: requested.range,
    assigneeId: known(requested.assigneeId, options.assignees, "unassigned"),
    customerId: known(requested.customerId, options.customers, "none"),
  };
  const rows = await prisma.deskTicket.findMany({
    where: ticketWhere(filters),
    orderBy: [{ createdAt: "asc" }, { ticketNumber: "asc" }],
    select: {
      id: true,
      ticketNumber: true,
      summary: true,
      status: true,
      createdAt: true,
      firstRespondedAt: true,
      resolvedAt: true,
      reopenedAt: true,
      reopenedCount: true,
      assignee: { select: { name: true } },
      customer: { select: { name: true, company: true } },
    },
  });
  const tickets: ReportTicket[] = rows.map(({ assignee, customer, ...ticket }) => ({
    ...ticket,
    assigneeName: assignee?.name ?? null,
    customerName: customer ? customer.company || customer.name : null,
  }));
  return {
    filters,
    timeZone,
    now,
    ...options,
    tickets,
    report: buildSupportReport(tickets, { range: filters.range, now, timeZone }),
  };
}

export type LoadedSupportReport = Awaited<ReturnType<typeof loadSupportReport>>;
