import { describe, expect, it } from "vitest";
import { wholeSecondSpan, wholeSecondsMs } from "@/lib/duration";
import { lineAmountMinor, secondsFromMs } from "@/lib/invoice-money";
import { buildInvoiceLines } from "@/lib/invoice-lines";
import { billAmountMinor, formatMoney } from "@/lib/money";
import { buildReport, slicesForEntry, type SourceEntry } from "@/lib/reports";
import { buildDailyTimesheet, buildWeeklyTimesheet, formatTrackedDuration } from "@/lib/timesheet";
import { zonedDayEnd, zonedDayStart } from "@/lib/time-zone";

const zone = "Asia/Colombo";
const day = "2026-10-06";
const dayStart = zonedDayStart(day, zone);

/** A timer run: both ends carry milliseconds, as `startTimer` and `stopTimer` store them. */
function run(lengthMs: number, startOffsetMs = 9 * 3_600_000 + 417) {
  const startedAt = new Date(dayStart.getTime() + startOffsetMs);
  return { startedAt, endedAt: new Date(startedAt.getTime() + lengthMs) };
}

function source(id: string, lengthMs: number, currency = "USD", amountMinor = 7500): SourceEntry {
  return {
    id,
    userId: "sam",
    userName: "Sam",
    projectId: "website",
    projectName: "Website",
    clientId: "acme",
    clientName: "Acme",
    ...run(lengthMs),
    billable: true,
    projectBillable: true,
    note: null,
    rate: { amountMinor, currency },
  };
}

function daily(entries: SourceEntry[]) {
  return buildDailyTimesheet({
    date: day,
    timeZone: zone,
    entries: entries.map((entry) => ({ ...entry, source: "timer" })),
  });
}

function invoiceLine(entries: SourceEntry[]) {
  const slices = entries.flatMap((entry) =>
    slicesForEntry(entry, dayStart, zonedDayEnd(day, zone), zone).map((slice) => ({
      timeEntryId: entry.id,
      projectId: entry.projectId,
      projectName: entry.projectName,
      userId: entry.userId,
      userName: entry.userName,
      day: slice.date,
      durationMs: slice.durationMs,
      sliceStart: entry.startedAt,
      sliceEnd: entry.endedAt,
      rateMinor: entry.rate!.amountMinor,
      unratedReason: null,
    })),
  );
  return buildInvoiceLines({
    grouping: "period",
    periodStart: day,
    periodEnd: day,
    currency: entries[0]!.rate!.currency,
    slices,
  }).lines[0];
}

const seconds = (value: number) => value * 1000;

describe("whole-second time", () => {
  it("drops milliseconds, keeps exact seconds, and never goes negative", () => {
    expect(wholeSecondsMs(new Date(0), new Date(5_999))).toBe(5_000);
    expect(wholeSecondsMs(new Date(999), new Date(5_999))).toBe(5_000);
    expect(wholeSecondsMs(new Date(5_000), new Date(0))).toBe(0);
    const span = wholeSecondSpan(new Date(1_900), new Date(7_100));
    expect([span.startedAt.getTime(), span.endedAt.getTime()]).toEqual([1_000, 6_000]);
  });
});

describe("displayed duration and billed amount agree", () => {
  const cases = [
    { name: "5s", ms: seconds(5) + 300, label: "5s", minor: 10 },
    { name: "30m 5s", ms: seconds(1805) + 300, label: "30m 5s", minor: 3760 },
    { name: "1h 0m 5s", ms: seconds(3605) + 300, label: "1h 0m 5s", minor: 7510 },
  ];
  const currencies = [
    { currency: "USD", money: (minor: number) => `USD ${(minor / 100).toFixed(2)}` },
    { currency: "LKR", money: (minor: number) => `LKR ${(minor / 100).toFixed(2)}` },
    { currency: "JPY", money: (minor: number) => `JPY ${minor.toLocaleString("en-US")}` },
    { currency: "BHD", money: (minor: number) => `BHD ${(minor / 1000).toFixed(3)}` },
  ];

  for (const { name, ms, label, minor } of cases) {
    for (const { currency, money } of currencies) {
      it(`${name} in ${currency} is the same in timesheets, reports, and invoices`, () => {
        const entry = source("one", ms, currency);
        const sheet = daily([entry]);
        expect(formatTrackedDuration(sheet.totalMs)).toBe(label);
        expect(sheet.moneyTotals).toEqual([{ currency, amountMinor: minor }]);
        expect(formatMoney(minor, currency)).toBe(money(minor));

        const week = buildWeeklyTimesheet({ date: day, timeZone: zone, entries: [{ ...entry, source: "timer" }] });
        expect(week.totalMs).toBe(sheet.totalMs);
        expect(week.moneyTotals).toEqual(sheet.moneyTotals);

        const report = buildReport({
          kind: "time-activity",
          entries: [entry],
          rangeStart: dayStart,
          rangeEnd: zonedDayEnd(day, zone),
          timeZone: zone,
          groupBy: "project",
          columns: ["hours", "amount"],
          showMoney: true,
          manager: true,
        });
        expect(report.totals?.hours).toBe(label);
        expect(report.totals?.[`amount:${currency}`]).toBe(money(minor));

        const line = invoiceLine([entry]);
        expect(line?.quantitySeconds).toBe(secondsFromMs(sheet.totalMs));
        expect(line?.amountMinor).toBe(minor);
      });
    }
  }

  it("shows nothing and bills nothing for 0s", () => {
    const sheet = daily([source("empty", 0)]);
    expect(formatTrackedDuration(0)).toBe("0m");
    expect(sheet.totalMs).toBe(0);
    expect(sheet.rows).toEqual([]);
    expect(sheet.moneyTotals).toEqual([]);
    expect(billAmountMinor(7500, 0)).toBe(0);
    expect(lineAmountMinor(7500, 0)).toBe(0);
  });

  it("bills 5s at $75.00 an hour as $0.10 whatever the stored milliseconds are", () => {
    for (const ms of [5_000, 5_040, 5_300, 5_520, 5_999]) {
      const sheet = daily([source("run", ms)]);
      expect(formatTrackedDuration(sheet.totalMs)).toBe("5s");
      expect(sheet.moneyTotals).toEqual([{ currency: "USD", amountMinor: 10 }]);
    }
  });

  it("rounds half up at the minor unit in 0, 2, and 3 decimal currencies", () => {
    // 1800 minor units an hour is exactly half a minor unit per second.
    expect(billAmountMinor(1800, 1000)).toBe(1);
    expect(billAmountMinor(1800, 3000)).toBe(2);
    expect(lineAmountMinor(1800, 1)).toBe(1);
  });

  it("sums rounded rows in timesheets and rounds the combined duration once on an invoice line", () => {
    const three = ["a", "b", "c"].map((id) => source(id, seconds(5) + 400));
    const sheet = daily(three);
    expect(formatTrackedDuration(sheet.totalMs)).toBe("15s");
    expect(sheet.moneyTotals).toEqual([{ currency: "USD", amountMinor: 30 }]);
    expect(invoiceLine(three)).toMatchObject({ quantitySeconds: 15, amountMinor: 31 });

    const combined = [source("half", seconds(1800) + 600), source("tail", seconds(5) + 600)];
    expect(formatTrackedDuration(daily(combined).totalMs)).toBe("30m 5s");
    expect(daily(combined).moneyTotals).toEqual([{ currency: "USD", amountMinor: 3760 }]);
    expect(invoiceLine(combined)).toMatchObject({ quantitySeconds: 1805, amountMinor: 3760 });
  });

  it("keeps every second when a run crosses local midnight", () => {
    const startedAt = new Date(dayStart.getTime() - 2_500);
    const entry = { ...source("night", 0), startedAt, endedAt: new Date(startedAt.getTime() + 5_800) };
    const slices = slicesForEntry(entry, zonedDayStart("2026-10-05", zone), zonedDayEnd(day, zone), zone);
    expect(slices.map((slice) => slice.durationMs)).toEqual([3_000, 2_000]);
  });
});
