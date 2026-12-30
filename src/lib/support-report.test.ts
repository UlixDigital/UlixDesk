import { describe, expect, it } from "vitest";
import {
  ageBucketKey,
  average,
  buildSupportReport,
  firstResponseSla,
  median,
  pendingSlaBreach,
  percentChange,
  resolutionSla,
  type ReportTicket,
} from "@/lib/support-report";
import { formatDuration, formatHours, formatPercent, formatSigned } from "@/lib/support-report-copy";
import { parseSupportReportFilters, supportReportQuery } from "@/lib/support-report-query";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// 12:00 on Dec 30 in Colombo.
const NOW = new Date("2026-12-30T06:30:00.000Z");
const timeZone = "Asia/Colombo";

const ago = (ms: number) => new Date(NOW.getTime() - ms);

let number = 0;
function ticket(overrides: Partial<ReportTicket> = {}): ReportTicket {
  number += 1;
  return {
    id: `t${number}`,
    ticketNumber: number,
    summary: `Ticket ${number}`,
    status: "OPEN",
    createdAt: ago(HOUR),
    firstRespondedAt: null,
    resolvedAt: null,
    reopenedAt: null,
    reopenedCount: 0,
    assigneeName: null,
    customerName: null,
    ...overrides,
  };
}

/** A ticket created `age` ago, answered and resolved after the given delays. */
function resolved(age: number, responseMs: number, resolveMs: number) {
  const createdAt = ago(age);
  return ticket({
    status: "COMPLETED",
    createdAt,
    firstRespondedAt: new Date(createdAt.getTime() + responseMs),
    resolvedAt: new Date(createdAt.getTime() + resolveMs),
  });
}

const build = (tickets: ReportTicket[], range: "7d" | "30d" | "90d" | "all" = "30d") =>
  buildSupportReport(tickets, { range, now: NOW, timeZone });

describe("support report maths", () => {
  it("takes the median, average, and percentage change", () => {
    expect(median([])).toBeNull();
    expect(median([5])).toBe(5);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(average([])).toBeNull();
    expect(average([2, 4, 9])).toBe(5);
    expect(percentChange(110, 100)).toBeCloseTo(10);
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(null, 5)).toBeNull();
  });

  it("puts each age in one bucket, with over 24 hours starting at 1–3d", () => {
    expect(ageBucketKey(4 * HOUR - 1)).toBe("lt4h");
    expect(ageBucketKey(4 * HOUR)).toBe("4-24h");
    expect(ageBucketKey(24 * HOUR)).toBe("4-24h");
    expect(ageBucketKey(24 * HOUR + 1)).toBe("1-3d");
    expect(ageBucketKey(3 * DAY + 1)).toBe("3-7d");
    expect(ageBucketKey(7 * DAY + 1)).toBe("7d+");
  });

  it("meets the targets only when strictly under 4 hours and 24 hours", () => {
    expect(firstResponseSla(resolved(3 * DAY, 4 * HOUR - 1, DAY), NOW)).toBe("met");
    expect(firstResponseSla(resolved(3 * DAY, 4 * HOUR, DAY), NOW)).toBe("breached");
    expect(resolutionSla(resolved(3 * DAY, HOUR, DAY - 1), NOW)).toBe("met");
    expect(resolutionSla(resolved(3 * DAY, HOUR, DAY), NOW)).toBe("breached");
  });

  it("judges tickets that have no response or resolution yet", () => {
    expect(firstResponseSla(ticket({ createdAt: ago(HOUR) }), NOW)).toBe("pending");
    expect(firstResponseSla(ticket({ createdAt: ago(5 * HOUR) }), NOW)).toBe("breached");
    expect(resolutionSla(ticket({ createdAt: ago(5 * HOUR) }), NOW)).toBe("pending");
    expect(resolutionSla(ticket({ createdAt: ago(25 * HOUR) }), NOW)).toBe("breached");
    expect(firstResponseSla(ticket({ status: "CANCELLED", createdAt: ago(DAY) }), NOW)).toBe("none");
    expect(resolutionSla(ticket({ status: "CANCELLED", createdAt: ago(9 * DAY) }), NOW)).toBe("none");
  });

  it("flags a pending ticket for a missing reply after 4 hours or any age over 24 hours", () => {
    expect(pendingSlaBreach(ticket({ createdAt: ago(4 * HOUR) }), NOW)).toEqual({
      firstResponse: false,
      resolution: false,
    });
    expect(pendingSlaBreach(ticket({ createdAt: ago(5 * HOUR) }), NOW)).toEqual({
      firstResponse: true,
      resolution: false,
    });
    expect(pendingSlaBreach(ticket({ createdAt: ago(25 * HOUR), firstRespondedAt: ago(24 * HOUR) }), NOW)).toEqual({
      firstResponse: false,
      resolution: true,
    });
  });
});

describe("buildSupportReport", () => {
  it("returns clean empty figures with no NaN or Infinity", () => {
    for (const range of ["7d", "30d", "90d", "all"] as const) {
      const report = build([], range);
      expect(report.volume).toMatchObject({ value: 0, deltaPercent: null });
      expect(report.firstResponse.medianMs).toBeNull();
      expect(report.resolution.averageMs).toBeNull();
      expect(report.reopen).toMatchObject({ rate: null, reopened: 0, deltaPoints: null });
      expect(report.trend.peak).toBeNull();
      expect(report.trend.dailyAverage).toBe(0);
      expect(report.split).toMatchObject({ waiting: 0, pendingAgent: 0, resolved: 0, total: 0 });
      expect(report.flow).toMatchObject({ totalOpened: 0, totalResolved: 0, net: 0 });
      expect(report.age).toMatchObject({ open: 0, atRisk: 0, atRiskPercent: null });
      expect(report.pending).toEqual([]);
      expect(JSON.stringify(report)).not.toMatch(/NaN|Infinity/);
    }
  });

  it("compares the range with the previous period of the same length", () => {
    const report = build(
      [
        resolved(2 * DAY, HOUR, 10 * HOUR),
        resolved(3 * DAY, 3 * HOUR, 20 * HOUR),
        resolved(4 * DAY, 2 * HOUR, 12 * HOUR),
        resolved(10 * DAY, 4 * HOUR, 28 * HOUR),
      ],
      "7d",
    );
    expect(report.volume).toMatchObject({ value: 3, previous: 1, deltaPercent: 200 });
    expect(report.firstResponse).toMatchObject({ medianMs: 2 * HOUR, previousMs: 4 * HOUR, deltaPercent: -50 });
    expect(report.resolution).toMatchObject({ averageMs: 14 * HOUR, previousMs: 28 * HOUR, deltaPercent: -50 });
  });

  it("has no previous period for All time", () => {
    const report = build([resolved(100 * DAY, HOUR, DAY)], "all");
    expect(report.hasPrevious).toBe(false);
    expect(report.volume).toMatchObject({ value: 1, previous: null, deltaPercent: null });
    expect(report.days).toBe(101);
  });

  it("measures the reopen rate against tickets resolved or reopened in the range", () => {
    const report = build(
      [
        resolved(2 * DAY, HOUR, 2 * HOUR),
        resolved(2 * DAY, HOUR, 2 * HOUR),
        resolved(2 * DAY, HOUR, 2 * HOUR),
        // Completed again after a reopen counts once.
        { ...resolved(3 * DAY, HOUR, DAY), reopenedAt: ago(2 * DAY + 2 * HOUR), reopenedCount: 1 },
        // Still open again, so its resolution time was cleared.
        ticket({ createdAt: ago(3 * DAY), reopenedAt: ago(DAY), reopenedCount: 2 }),
      ],
      "7d",
    );
    expect(report.reopen).toMatchObject({ reopened: 2, base: 5, rate: 0.4 });
  });

  it("splits the range cohort and leaves cancelled tickets out", () => {
    const report = build([
      ticket({ status: "WAITING_FOR_CUSTOMER" }),
      ticket({ status: "CUSTOMER_RESPONDED" }),
      ticket({ status: "OPEN" }),
      ticket({ status: "IN_PROGRESS" }),
      resolved(DAY, HOUR, 2 * HOUR),
      ticket({ status: "CANCELLED" }),
    ]);
    expect(report.split).toEqual({ waiting: 1, pendingAgent: 3, resolved: 1, cancelled: 1, total: 5 });
    expect(report.flow).toMatchObject({ totalOpened: 5, totalResolved: 1, net: 4 });
  });

  it("ages the whole open backlog whatever the range, and lists it oldest first", () => {
    const report = build(
      [
        ticket({ createdAt: ago(2 * HOUR) }),
        ticket({ createdAt: ago(10 * HOUR), status: "WAITING_FOR_CUSTOMER" }),
        ticket({ createdAt: ago(2 * DAY), status: "IN_PROGRESS" }),
        ticket({ createdAt: ago(5 * DAY) }),
        ticket({ createdAt: ago(40 * DAY), status: "CUSTOMER_RESPONDED" }),
        resolved(50 * DAY, HOUR, DAY),
      ],
      "7d",
    );
    expect(report.age.buckets.map((bucket) => bucket.count)).toEqual([1, 1, 1, 1, 1]);
    expect(report.age).toMatchObject({ open: 5, atRisk: 3, atRiskPercent: 60 });
    expect(report.pending.map((row) => row.ageMs)).toEqual([40 * DAY, 5 * DAY, 2 * DAY, 2 * HOUR]);
  });

  it("buckets days and weeks by the workspace time zone", () => {
    // 00:30 on Dec 30 in Colombo, still Dec 29 in UTC.
    const report = build([ticket({ createdAt: new Date("2026-12-29T19:00:00.000Z") })], "7d");
    expect(report.endDay).toBe("2026-12-30");
    expect(report.startDay).toBe("2026-12-24");
    expect(report.flow.unit).toBe("day");
    expect(report.trend.points.at(-1)).toMatchObject({ label: "Dec 30", created: 1 });
    expect(build([], "30d").flow.buckets.map((bucket) => bucket.label)).toEqual([
      "Wk 1",
      "Wk 2",
      "Wk 3",
      "Wk 4",
      "Wk 5",
    ]);
    expect(build([resolved(400 * DAY, HOUR, DAY)], "all").flow.unit).toBe("month");
  });
});

describe("support report formatting and URL state", () => {
  it("formats durations, percentages, and signed changes", () => {
    expect(formatDuration(null)).toBe("—");
    expect(formatDuration(18 * 60_000)).toBe("18m");
    expect(formatDuration(4 * HOUR + 22 * 60_000)).toBe("4h 22m");
    expect(formatDuration(30 * HOUR)).toBe("1d 6h");
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(42.105)).toBe("42.1%");
    expect(formatSigned(-12, "%")).toContain("12%");
    expect(formatHours(5.2 * HOUR)).toBe("5.2h");
  });

  it("ignores unknown ranges and leaves defaults out of links", () => {
    expect(parseSupportReportFilters({ range: "5y" })).toEqual({ range: "30d", assigneeId: "", customerId: "" });
    const filters = parseSupportReportFilters(new URLSearchParams("range=7d&assignee=unassigned&customer=none"));
    expect(filters).toEqual({ range: "7d", assigneeId: "unassigned", customerId: "none" });
    expect(supportReportQuery(parseSupportReportFilters({}))).toBe("");
    expect(supportReportQuery(filters, { tab: "open-vs-resolved" })).toBe(
      "?tab=open-vs-resolved&range=7d&assignee=unassigned&customer=none",
    );
  });
});
