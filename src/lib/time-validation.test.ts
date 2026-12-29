import { describe, expect, it } from "vitest";
import { timeCopy } from "@/lib/time-copy";
import {
  billableDefault,
  emptyTimeEntryFormValues,
  entryClockValues,
  intervalError,
  intervalsOverlap,
  manualEntryEndsNextDay,
  validateTimeEntryInput,
} from "@/lib/time-validation";

const now = new Date("2026-10-09T18:00:00.000Z");

function values(overrides: Partial<ReturnType<typeof emptyTimeEntryFormValues>> = {}) {
  return {
    ...emptyTimeEntryFormValues("UTC", "2026-10-09"),
    projectId: "project-1",
    startTime: "09:00",
    endTime: "10:00",
    ...overrides,
  };
}

describe("validateTimeEntryInput", () => {
  it("accepts a same-day range and trims the note", () => {
    const result = validateTimeEntryInput(
      values({ note: "  Deep work  ", billable: false }),
      now,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.startedAt.toISOString()).toBe("2026-10-09T09:00:00.000Z");
    expect(result.data.endedAt.toISOString()).toBe("2026-10-09T10:00:00.000Z");
    expect(result.data.note).toBe("Deep work");
    expect(result.data.billable).toBe(false);
  });

  it("requires a project", () => {
    const result = validateTimeEntryInput(values({ projectId: "  " }), now);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.projectId).toBe(timeCopy.projectRequired);
  });

  it("rolls a strictly earlier To onto the next day and rejects equal times", () => {
    const overnight = validateTimeEntryInput(
      values({
        date: "2026-10-08",
        startTime: "23:00",
        endTime: "00:30",
      }),
      now,
    );
    const equal = validateTimeEntryInput(
      values({
        date: "2026-10-08",
        startTime: "09:00",
        endTime: "09:00",
      }),
      now,
    );
    expect(overnight.ok).toBe(true);
    expect(equal.ok).toBe(false);
    if (!overnight.ok || equal.ok) return;
    expect(overnight.data.startedAt.toISOString()).toBe("2026-10-08T23:00:00.000Z");
    expect(overnight.data.endedAt.toISOString()).toBe("2026-10-09T00:30:00.000Z");
    expect(equal.errors.endTime).toBe(timeCopy.endAfterStart);
    expect(equal.values.endDate).toBe("");
    expect(
      manualEntryEndsNextDay({
        date: "2026-10-08",
        endDate: "",
        startTime: "23:00",
        endTime: "00:30",
      }),
    ).toBe(true);
    expect(
      manualEntryEndsNextDay({
        date: "2026-10-08",
        endDate: "",
        startTime: "09:00",
        endTime: "09:00",
      }),
    ).toBe(false);
  });

  it("allows a deliberate 24-hour entry when the end date is the next day", () => {
    const result = validateTimeEntryInput(
      values({
        date: "2026-10-08",
        endDate: "2026-10-09",
        startTime: "09:00",
        endTime: "09:00",
      }),
      now,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.startedAt.toISOString()).toBe("2026-10-08T09:00:00.000Z");
    expect(result.data.endedAt.toISOString()).toBe("2026-10-09T09:00:00.000Z");
    expect(
      manualEntryEndsNextDay({
        date: "2026-10-08",
        endDate: "2026-10-09",
        startTime: "09:00",
        endTime: "09:00",
      }),
    ).toBe(false);
  });

  it("rejects an overnight end that is still in the future", () => {
    const result = validateTimeEntryInput(
      values({ startTime: "23:00", endTime: "00:30" }),
      now,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.endTime).toBe(timeCopy.futureEnd);
    expect(result.values.endDate).toBe("2026-10-10");
  });

  it("rejects an explicit end date that is not after the start", () => {
    const result = validateTimeEntryInput(
      values({
        date: "2026-10-08",
        endDate: "2026-10-07",
        startTime: "10:00",
        endTime: "11:00",
      }),
      now,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.endTime).toBe(timeCopy.endAfterStart);
  });

  it("rejects a fall-back range that runs longer than 24 hours, including an explicit next midnight", () => {
    const rolled = validateTimeEntryInput(
      values({
        timeZone: "America/New_York",
        date: "2026-11-01",
        startTime: "00:30",
        endTime: "00:00",
      }),
      new Date("2026-11-03T12:00:00.000Z"),
    );
    const explicit = validateTimeEntryInput(
      values({
        timeZone: "America/New_York",
        date: "2026-11-01",
        endDate: "2026-11-02",
        startTime: "00:00",
        endTime: "00:00",
      }),
      new Date("2026-11-03T12:00:00.000Z"),
    );
    const equal = validateTimeEntryInput(
      values({
        timeZone: "America/New_York",
        date: "2026-11-01",
        startTime: "00:00",
        endTime: "00:00",
      }),
      new Date("2026-11-03T12:00:00.000Z"),
    );
    expect(rolled.ok).toBe(false);
    expect(explicit.ok).toBe(false);
    expect(equal.ok).toBe(false);
    if (rolled.ok || explicit.ok || equal.ok) return;
    expect(rolled.errors.endTime).toBe(timeCopy.tooLong);
    expect(explicit.errors.endTime).toBe(timeCopy.tooLong);
    expect(equal.errors.endTime).toBe(timeCopy.endAfterStart);
  });

  it("rejects a rolled end that falls in a spring-forward gap", () => {
    const result = validateTimeEntryInput(
      values({
        timeZone: "America/New_York",
        date: "2026-03-07",
        startTime: "03:00",
        endTime: "02:30",
      }),
      new Date("2026-03-10T12:00:00.000Z"),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.endTime).toBe(timeCopy.invalidTime);
  });

  it("rejects an end time in the future and allows an end time equal to now", () => {
    const future = validateTimeEntryInput(
      values({ startTime: "17:30", endTime: "18:30" }),
      now,
    );
    const exact = validateTimeEntryInput(
      values({ startTime: "17:00", endTime: "18:00" }),
      now,
    );
    expect(future.ok).toBe(false);
    if (future.ok) return;
    expect(future.errors.endTime).toBe(timeCopy.futureEnd);
    expect(exact.ok).toBe(true);
  });

  it("allows exactly 24 hours and rejects anything longer", () => {
    const exactly = intervalError({
      startedAt: new Date("2026-10-08T18:00:00.000Z"),
      endedAt: new Date("2026-10-09T18:00:00.000Z"),
      now,
    });
    const over = intervalError({
      startedAt: new Date("2026-10-08T17:59:59.999Z"),
      endedAt: new Date("2026-10-09T18:00:00.000Z"),
      now,
    });
    expect(exactly).toBeNull();
    expect(over).toBe("too-long");
  });

  it("rejects a fall-back local day that runs longer than 24 hours", () => {
    const result = validateTimeEntryInput(
      values({
        timeZone: "America/New_York",
        date: "2026-11-01",
        startTime: "00:00",
        endTime: "23:59",
      }),
      new Date("2026-11-02T12:00:00.000Z"),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.endTime).toBe(timeCopy.tooLong);
  });

  it("allows a 24-hour span on that same fall-back day", () => {
    const result = validateTimeEntryInput(
      values({
        timeZone: "America/New_York",
        date: "2026-11-01",
        startTime: "00:00",
        endTime: "23:00",
      }),
      new Date("2026-11-02T12:00:00.000Z"),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.endedAt.getTime() - result.data.startedAt.getTime()).toBe(
      24 * 60 * 60 * 1000,
    );
  });

  it("rejects a time that does not exist during spring forward", () => {
    const result = validateTimeEntryInput(
      values({
        timeZone: "America/New_York",
        date: "2026-03-08",
        startTime: "02:30",
        endTime: "03:30",
      }),
      new Date("2026-03-09T12:00:00.000Z"),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.startTime).toBe(timeCopy.invalidTime);
  });

  it("counts a 2000-character note after turning CRLF into LF", () => {
    const note = "a\r\n".repeat(999) + "ab";
    expect(note.length).toBe(2999);
    const result = validateTimeEntryInput(values({ note }), now);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.note).toBe(`${"a\n".repeat(999)}ab`);
    expect(result.data.note?.length).toBe(2000);

    const over = validateTimeEntryInput(
      values({ note: `${"a\n".repeat(1000)}b` }),
      now,
    );
    expect(over.ok).toBe(false);
    if (over.ok) return;
    expect(over.errors.note).toBe(timeCopy.noteTooLong);
  });

  it("rejects an invalid date, an invalid time, and a note that is too long", () => {
    const result = validateTimeEntryInput(
      values({
        date: "2026-02-31",
        startTime: "25:00",
        endTime: "",
        note: "x".repeat(2001),
      }),
      now,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.date).toBe(timeCopy.invalidDate);
    expect(result.errors.startTime).toBe(timeCopy.invalidTime);
    expect(result.errors.endTime).toBe(timeCopy.invalidTime);
    expect(result.errors.note).toBe(timeCopy.noteTooLong);
  });

  it("treats touching ranges as separate and overlapping ranges as overlaps", () => {
    const morningEnd = new Date("2026-10-09T10:00:00.000Z");
    const nextStart = new Date("2026-10-09T10:00:00.000Z");
    expect(
      intervalsOverlap(
        new Date("2026-10-09T09:00:00.000Z"),
        morningEnd,
        nextStart,
        new Date("2026-10-09T11:00:00.000Z"),
      ),
    ).toBe(false);
    expect(
      intervalsOverlap(
        new Date("2026-10-09T09:00:00.000Z"),
        new Date("2026-10-09T10:30:00.000Z"),
        new Date("2026-10-09T10:00:00.000Z"),
        new Date("2026-10-09T11:00:00.000Z"),
      ),
    ).toBe(true);
  });

  it("defaults billable from the selected project", () => {
    const projects = [
      { id: "a", billable: true },
      { id: "b", billable: false },
    ];
    expect(billableDefault(projects, "b")).toBe(false);
    expect(billableDefault(projects, "a")).toBe(true);
    expect(billableDefault(projects, "")).toBe(true);
  });
});

describe("editing a short entry", () => {
  const zone = "Asia/Colombo";
  /** A 5.3s timer run at 20:06 Colombo, stored with milliseconds. */
  const stored = {
    startedAt: new Date("2026-10-08T14:36:12.417Z"),
    endedAt: new Date("2026-10-08T14:36:17.717Z"),
  };
  const shown = () => {
    const clock = entryClockValues(stored, zone);
    return values({
      timeZone: zone,
      date: clock.date,
      endDate: clock.endDate === clock.date ? "" : clock.endDate,
      startTime: clock.startTime,
      endTime: clock.endTime,
    });
  };

  it("shows distinct From and To times with seconds", () => {
    expect(entryClockValues(stored, zone)).toEqual({
      date: "2026-10-08",
      endDate: "2026-10-08",
      startTime: "20:06:12",
      endTime: "20:06:17",
    });
  });

  it("keeps the stored instants when the times are not changed", () => {
    const result = validateTimeEntryInput({ ...shown(), note: "Renamed" }, now, stored);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.startedAt).toEqual(stored.startedAt);
    expect(result.data.endedAt).toEqual(stored.endedAt);
  });

  it("accepts a run that starts and ends inside one clock second when unchanged", () => {
    const blink = {
      startedAt: new Date("2026-10-08T14:36:12.100Z"),
      endedAt: new Date("2026-10-08T14:36:12.900Z"),
    };
    const result = validateTimeEntryInput(
      values({ timeZone: zone, date: "2026-10-08", startTime: "20:06:12", endTime: "20:06:12" }),
      now,
      blink,
    );
    expect(result.ok && result.data.endedAt).toEqual(blink.endedAt);
  });

  it("saves edited seconds, and reads HH:MM as zero seconds", () => {
    const edited = validateTimeEntryInput({ ...shown(), endTime: "20:06:45" }, now, stored);
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.data.startedAt.toISOString()).toBe("2026-10-08T14:36:12.000Z");
    expect(edited.data.endedAt.toISOString()).toBe("2026-10-08T14:36:45.000Z");

    const minutes = validateTimeEntryInput(
      values({ date: "2026-10-08", startTime: "09:00", endTime: "09:00:05" }),
      now,
    );
    expect(minutes.ok).toBe(true);
    if (!minutes.ok) return;
    expect(minutes.data.endedAt.getTime() - minutes.data.startedAt.getTime()).toBe(5_000);
  });

  it("compares HH:MM and HH:MM:SS as clock times, not as strings", () => {
    const sameInstant = { date: "2026-10-08", endDate: "", startTime: "20:06:00", endTime: "20:06" };
    expect(manualEntryEndsNextDay(sameInstant)).toBe(false);
    const result = validateTimeEntryInput(values(sameInstant), now);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.endTime).toBe(timeCopy.endAfterStart);
    expect(manualEntryEndsNextDay({ ...sameInstant, startTime: "20:06:01" })).toBe(true);
  });

  it("rejects impossible seconds", () => {
    const result = validateTimeEntryInput(values({ startTime: "09:00:60" }), now);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.startTime).toBe(timeCopy.invalidTime);
  });
});
