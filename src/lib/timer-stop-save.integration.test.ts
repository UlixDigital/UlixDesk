import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { POST as noteRoute } from "@/app/api/timer/note/route";
import { POST as stopRoute } from "@/app/api/timer/stop/route";
import { saveTimerNoteAction, stopTimerAction } from "@/app/timesheets/actions";
import { prisma } from "@/lib/db";
import { createProject } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { createTestUser, signInAs } from "@/lib/test-actor";
import { timeCopy } from "@/lib/time-copy";
import { durationMs, finishTimer, saveStoppedTimerNote, startTimer } from "@/lib/time-entries";

const startedAt = new Date("2026-10-09T10:00:00.000Z");
const stoppedAt = new Date("2026-10-09T11:15:30.000Z");
const later = new Date("2026-10-09T11:20:00.000Z");
const FULL_MS = 75.5 * 60 * 1000;

let userId = "";
let cookie = "";
let projectId = "";

beforeEach(async () => {
  await resetTestDatabase();
  const signedIn = await signInAs("member", "stop-save@ulix.test");
  userId = signedIn.user.id;
  cookie = signedIn.cookie;
  projectId = (
    await createProject({ name: "Website", description: null, clientId: null, billable: true })
  ).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function start(note = "", now = startedAt) {
  const result = await startTimer({ projectId, note, now, userId });
  if (!result.ok) throw new Error(result.code);
  return result.timer.id;
}

function entry(id: string) {
  return prisma.timeEntry.findUniqueOrThrow({ where: { id } });
}

function save(entryId: string, note: string, baseNote = "") {
  return saveStoppedTimerNote({ entryId, userId, note, baseNote, now: later });
}

function post(path: string, body: unknown) {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=${cookie}` },
    body: JSON.stringify(body),
  });
}

describe("repeating Stop", () => {
  it("returns the saved entry without moving its end or logging twice", async () => {
    const entryId = await start("Typed before");
    const first = await finishTimer(stoppedAt, userId, { entryId });
    const second = await finishTimer(later, userId, { entryId });

    for (const result of [first, second]) {
      expect(result.ok).toBe(true);
      if (result.ok) expect(durationMs(result.entry)).toBe(FULL_MS);
    }
    expect(await entry(entryId)).toMatchObject({ endedAt: stoppedAt, note: "Typed before" });
    expect(await prisma.timeChange.count({ where: { action: "stopped" } })).toBe(1);
    expect(await prisma.runningTimer.count()).toBe(0);
  });

  it("answers two concurrent stops with the same duration", async () => {
    const entryId = await start();
    const results = await Promise.all([
      finishTimer(stoppedAt, userId, { entryId }),
      finishTimer(stoppedAt, userId, { entryId }),
    ]);
    expect(results.map((result) => (result.ok ? durationMs(result.entry) : null))).toEqual([
      FULL_MS,
      FULL_MS,
    ]);
    expect(await prisma.timeChange.count({ where: { action: "stopped" } })).toBe(1);
  });

  it("leaves a newer timer running when an old page asks to stop an earlier one", async () => {
    const oldId = await start();
    await finishTimer(stoppedAt, userId, { entryId: oldId });
    const newId = await start("", later);

    const result = await finishTimer(new Date("2026-10-09T12:00:00.000Z"), userId, {
      entryId: oldId,
    });
    expect(result.ok && result.entry.id).toBe(oldId);
    expect((await entry(newId)).endedAt).toBeNull();
    expect(await prisma.runningTimer.count()).toBe(1);
  });

  it("does not hand one person's entry to another", async () => {
    const entryId = await start();
    await finishTimer(stoppedAt, userId, { entryId });
    const other = await createTestUser("member", "other@ulix.test");
    expect(await finishTimer(later, other.id, { entryId })).toMatchObject({
      ok: false,
      code: "not-running",
    });
  });
});

describe("Save and exit", () => {
  it("saves the note on the stopped entry and keeps its full duration", async () => {
    const entryId = await start();
    await finishTimer(stoppedAt, userId, { entryId });
    expect((await save(entryId, "Line one\r\nLine two  ")).ok).toBe(true);

    const row = await entry(entryId);
    expect(row).toMatchObject({ startedAt, endedAt: stoppedAt, note: "Line one\nLine two" });
    expect(await prisma.timeChange.count({ where: { action: "edited" } })).toBe(1);

    expect((await save(entryId, "Line one\nLine two")).ok).toBe(true);
    expect(await prisma.timeChange.count({ where: { action: "edited" } })).toBe(1);
  });

  it("starts a separate session afterwards and leaves the saved one intact", async () => {
    const firstId = await start();
    await finishTimer(stoppedAt, userId, { entryId: firstId });
    await save(firstId, "First session");

    const secondId = await start("", later);
    expect(secondId).not.toBe(firstId);
    expect(await entry(firstId)).toMatchObject({
      startedAt,
      endedAt: stoppedAt,
      note: "First session",
    });
    expect(await entry(secondId)).toMatchObject({ startedAt: later, endedAt: null, note: null });
    expect(await prisma.runningTimer.findUnique({ where: { id: userId } })).toMatchObject({
      timeEntryId: secondId,
    });
  });

  it("does not overwrite a note changed somewhere else, or blank one left untouched", async () => {
    const entryId = await start("Original");
    await finishTimer(stoppedAt, userId, { entryId });
    await prisma.timeEntry.update({ where: { id: entryId }, data: { note: "Edited in Timesheets" } });

    expect(await save(entryId, "Typed in the panel", "Original")).toEqual({
      ok: false,
      code: "note-conflict",
    });
    expect((await save(entryId, "Original", "Original")).ok).toBe(true);
    expect((await entry(entryId)).note).toBe("Edited in Timesheets");
  });

  it("refuses a running entry, another person's entry, and a note that is too long", async () => {
    const entryId = await start();
    expect(await save(entryId, "Early")).toEqual({ ok: false, code: "still-running" });
    await finishTimer(stoppedAt, userId, { entryId });
    const other = await createTestUser("member", "other@ulix.test");
    expect(
      await saveStoppedTimerNote({ entryId, userId: other.id, note: "x", baseNote: "", now: later }),
    ).toEqual({ ok: false, code: "entry-gone" });
    expect(await save(entryId, "x".repeat(2001))).toEqual({ ok: false, code: "note-too-long" });
    expect((await entry(entryId)).note).toBeNull();
  });

  it("works through the web actions", async () => {
    const entryId = await start("", new Date(Date.now() - 5000));
    const formData = new FormData();
    formData.set("entryId", entryId);
    const first = await stopTimerAction({ error: null, warnings: [] }, formData);
    const second = await stopTimerAction({ error: null, warnings: [] }, formData);
    expect(second.error).toBeNull();
    expect(second.stopped).toEqual(first.stopped);
    expect(first.stopped).toMatchObject({ entryId, projectName: "Website", note: "" });

    formData.set("note", "From the header");
    formData.set("baseNote", "");
    expect(await saveTimerNoteAction(formData)).toMatchObject({ ok: true });
    expect((await entry(entryId)).note).toBe("From the header");

    formData.set("entryId", "missing");
    expect(await saveTimerNoteAction(formData)).toEqual({ ok: false, error: timeCopy.entryGone });
  });

  it("works through the extension API", async () => {
    const entryId = await start("", new Date(Date.now() - 5000));
    const stopped = await stopRoute(post("/api/timer/stop", { entryId }));
    const again = await stopRoute(post("/api/timer/stop", { entryId }));
    expect(again.status).toBe(200);
    expect((await again.json()).entry).toEqual((await stopped.json()).entry);

    const saved = await noteRoute(
      post("/api/timer/note", { entryId, note: "From Chrome", baseNote: "" }),
    );
    expect(saved.status).toBe(200);
    expect((await saved.json()).entry).toMatchObject({ id: entryId, note: "From Chrome" });

    expect((await noteRoute(post("/api/timer/note", { entryId }))).status).toBe(400);
    const conflict = await noteRoute(
      post("/api/timer/note", { entryId, note: "Other", baseNote: "" }),
    );
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toMatchObject({ code: "NOTE_CONFLICT" });
  });
});
