import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as heartbeatRoute } from "@/app/api/timer/heartbeat/route";
import { GET as getTimer } from "@/app/api/timer/route";
import { POST as startRoute } from "@/app/api/timer/start/route";
import { POST as stopRoute } from "@/app/api/timer/stop/route";
import { loadDashboard } from "@/lib/dashboard";
import { prisma } from "@/lib/db";
import { createExtensionSession } from "@/lib/extension-session";
import { createProject } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { createSession } from "@/lib/session";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { createTestUser } from "@/lib/test-actor";
import {
  finishTimer,
  getRunningTimer,
  listEntriesOverlapping,
  recordExtensionHeartbeat,
  settleExpiredExtensionTimers,
  startTimer,
  stopTimer,
} from "@/lib/time-entries";
import { HEARTBEAT_TIMEOUT_ENV } from "@/lib/timer-heartbeat-policy";

let userId = "";
const previousTimeout = process.env[HEARTBEAT_TIMEOUT_ENV];

beforeEach(async () => {
  await resetTestDatabase();
  userId = (await createTestUser("member", "heartbeat@ulix.test")).id;
});

afterEach(() => {
  if (previousTimeout === undefined) delete process.env[HEARTBEAT_TIMEOUT_ENV];
  else process.env[HEARTBEAT_TIMEOUT_ENV] = previousTimeout;
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function makeProject() {
  return createProject({
    name: "Website",
    description: null,
    clientId: null,
    billable: true,
  });
}

function jsonPost(url: string, body: unknown, headers: HeadersInit) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("extension heartbeat auto-stop", () => {
  it("stores a heartbeat only for a timer started from the extension", async () => {
    const project = await makeProject();
    const now = new Date("2026-10-09T12:00:00.000Z");
    const extension = await startTimer({
      userId,
      projectId: project.id,
      note: "From Chrome",
      now,
      source: "extension",
    });
    expect(extension.ok).toBe(true);
    if (!extension.ok) return;
    const row = await prisma.timeEntry.findUniqueOrThrow({ where: { id: extension.timer.id } });
    expect(row.lastHeartbeatAt).toEqual(now);

    await stopTimer(new Date(now.getTime() + 2_000), userId, { source: "extension" });
    const web = await startTimer({
      userId,
      projectId: project.id,
      note: "From the web",
      now: new Date(now.getTime() + 5_000),
      source: "web",
    });
    expect(web.ok).toBe(true);
    if (!web.ok) return;
    const webRow = await prisma.timeEntry.findUniqueOrThrow({ where: { id: web.timer.id } });
    expect(webRow.lastHeartbeatAt).toBeNull();
  });

  it("stops a heartbeated timer at lastHeartbeatAt plus the timeout", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    const started = await startTimer({
      userId,
      projectId: project.id,
      note: "",
      now: heartbeat,
      source: "extension",
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const early = await settleExpiredExtensionTimers(new Date(heartbeat.getTime() + 1_999), 2_000);
    expect(early).toEqual([]);
    expect((await prisma.timeEntry.findUniqueOrThrow({ where: { id: started.timer.id } })).endedAt).toBeNull();

    const stoppedAt = new Date(heartbeat.getTime() + 2_000);
    const settled = await settleExpiredExtensionTimers(stoppedAt, 2_000);
    expect(settled).toHaveLength(1);
    expect(settled[0]?.entry.endedAt).toEqual(stoppedAt);
    expect(settled[0]?.capped).toBe(false);

    const row = await prisma.timeEntry.findUniqueOrThrow({ where: { id: started.timer.id } });
    expect(row.endedAt).toEqual(stoppedAt);
    expect(await prisma.runningTimer.count()).toBe(0);
    const change = await prisma.timeChange.findFirstOrThrow({
      where: { timeEntryId: row.id, action: "stopped" },
    });
    expect(change.source).toBe("extension");
    expect(change.changedAt).toEqual(stoppedAt);
    expect(change.afterEndedAt).toEqual(stoppedAt);
    expect(change.afterDurationMs).toBe(2_000);
  });

  it("does not stop a web timer whose heartbeat is null", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    const started = await startTimer({
      userId,
      projectId: project.id,
      note: "Web only",
      now: heartbeat,
      source: "web",
    });
    expect(started.ok).toBe(true);
    const settled = await settleExpiredExtensionTimers(new Date(heartbeat.getTime() + 60_000), 2_000);
    expect(settled).toEqual([]);
    const running = await getRunningTimer(userId);
    expect(running?.note).toBe("Web only");
    expect(running?.endedAt).toBeNull();
  });

  it("keeps the timer when a heartbeat arrives before the timeout", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    await startTimer({
      userId,
      projectId: project.id,
      note: "",
      now: heartbeat,
      source: "extension",
    });
    const refreshed = new Date(heartbeat.getTime() + 1_500);
    const timer = await recordExtensionHeartbeat(userId, refreshed);
    expect(timer).not.toBeNull();
    const row = await prisma.timeEntry.findFirstOrThrow({ where: { userId } });
    expect(row.lastHeartbeatAt).toEqual(refreshed);
    expect(row.endedAt).toBeNull();

    const settled = await settleExpiredExtensionTimers(new Date(heartbeat.getTime() + 2_000), 2_000);
    expect(settled).toEqual([]);
    expect((await prisma.timeEntry.findFirstOrThrow({ where: { userId } })).endedAt).toBeNull();
  });

  it("does not revive a timer after the heartbeat has expired", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    await startTimer({
      userId,
      projectId: project.id,
      note: "",
      now: heartbeat,
      source: "extension",
    });
    const stoppedAt = new Date(heartbeat.getTime() + 2_000);
    await settleExpiredExtensionTimers(stoppedAt, 2_000);
    const revived = await recordExtensionHeartbeat(userId, new Date(heartbeat.getTime() + 9_000));
    expect(revived).toBeNull();
    const row = await prisma.timeEntry.findFirstOrThrow({ where: { userId } });
    expect(row.endedAt).toEqual(stoppedAt);
    expect(await prisma.runningTimer.count()).toBe(0);
  });

  it("lets a newer heartbeat win over a stale auto-stop", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    const started = await startTimer({
      userId,
      projectId: project.id,
      note: "",
      now: heartbeat,
      source: "extension",
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const fresh = new Date(heartbeat.getTime() + 1_500);
    await prisma.timeEntry.update({
      where: { id: started.timer.id },
      data: { lastHeartbeatAt: fresh },
    });
    const stopped = await stopTimer(new Date(heartbeat.getTime() + 2_000), userId, {
      source: "extension",
      changedAt: new Date(heartbeat.getTime() + 2_000),
      endedAt: new Date(heartbeat.getTime() + 2_000),
      heartbeatNotAfter: heartbeat,
    });
    expect(stopped.ok).toBe(false);
    const row = await prisma.timeEntry.findUniqueOrThrow({ where: { id: started.timer.id } });
    expect(row.endedAt).toBeNull();
    expect(row.lastHeartbeatAt).toEqual(fresh);
  });

  it("stops a manual request at now while the heartbeat is still fresh", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    await startTimer({
      userId,
      projectId: project.id,
      note: "",
      now: heartbeat,
      source: "extension",
    });
    const clicked = new Date(heartbeat.getTime() + 1_500);
    const stopped = await stopTimer(clicked, userId, { source: "web", changedAt: clicked });
    expect(stopped.ok).toBe(true);
    if (!stopped.ok) return;
    expect(stopped.entry.endedAt).toEqual(clicked);

    await startTimer({
      userId,
      projectId: project.id,
      note: "",
      now: new Date(clicked.getTime() + 1_000),
      source: "extension",
    });
    const again = new Date(clicked.getTime() + 3_000);
    const finished = await finishTimer(again, userId, { source: "extension", changedAt: again });
    expect(finished.ok).toBe(true);
    if (!finished.ok) return;
    expect(finished.entry.endedAt).toEqual(again);
  });

  it("records the exact deadline when a stop arrives after the heartbeat expired", async () => {
    process.env[HEARTBEAT_TIMEOUT_ENV] = "2";
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    await startTimer({
      userId,
      projectId: project.id,
      note: "",
      now: heartbeat,
      source: "extension",
    });
    const clicked = new Date(heartbeat.getTime() + 8_000);
    const finished = await finishTimer(clicked, userId, { source: "web", changedAt: clicked });
    expect(finished.ok).toBe(true);
    if (!finished.ok) return;
    expect(finished.entry.endedAt).toEqual(new Date(heartbeat.getTime() + 2_000));
  });

  it("lets concurrent callers wait for the in-flight settle", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    const started = await startTimer({
      userId,
      projectId: project.id,
      note: "Chrome",
      now: heartbeat,
      source: "extension",
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const now = new Date(heartbeat.getTime() + 700_000);
    const stoppedAt = new Date(heartbeat.getTime() + 600_000);

    const [first, second, third] = await Promise.all([
      settleExpiredExtensionTimers(now),
      settleExpiredExtensionTimers(now),
      settleExpiredExtensionTimers(now),
    ]);
    expect(first).toHaveLength(1);
    expect(second).toEqual(first);
    expect(third).toEqual(first);
    expect(first[0]?.entry.endedAt).toEqual(stoppedAt);
    expect((await prisma.timeEntry.findUniqueOrThrow({ where: { id: started.timer.id } })).endedAt).toEqual(
      stoppedAt,
    );
    expect(await prisma.runningTimer.count()).toBe(0);
  });

  it("shows a stopped timer on the first dashboard and timer read together", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    await startTimer({
      userId,
      projectId: project.id,
      note: "Chrome",
      now: heartbeat,
      source: "extension",
    });
    const now = new Date(heartbeat.getTime() + 700_000);
    const stoppedAt = new Date(heartbeat.getTime() + 600_000);

    const [timer, dashboard] = await Promise.all([
      getRunningTimer(userId),
      loadDashboard({ role: "admin", now }),
    ]);

    expect(timer).toBeNull();
    expect(dashboard.ok).toBe(true);
    if (!dashboard.ok) return;
    expect(dashboard.dashboard.online.find((person) => person.userId === userId)?.working).toBe(false);
    expect((await prisma.timeEntry.findFirstOrThrow({ where: { userId } })).endedAt).toEqual(stoppedAt);
  });

  it("does not deadlock when settle runs again inside the active settle", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    await startTimer({
      userId,
      projectId: project.id,
      note: "Chrome",
      now: heartbeat,
      source: "extension",
    });
    const now = new Date(heartbeat.getTime() + 700_000);
    const original = prisma.runningTimer.findMany.bind(prisma.runningTimer);
    prisma.runningTimer.findMany = (async (...args: Parameters<typeof original>) => {
      await settleExpiredExtensionTimers(now);
      return original(...args);
    }) as typeof prisma.runningTimer.findMany;
    try {
      const settled = await settleExpiredExtensionTimers(now);
      expect(settled).toHaveLength(1);
      expect(settled[0]?.entry.endedAt).toEqual(new Date(heartbeat.getTime() + 600_000));
    } finally {
      prisma.runningTimer.findMany = original;
    }
  });

  it("runs a later settle after an earlier settle fails", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    await startTimer({
      userId,
      projectId: project.id,
      note: "Chrome",
      now: heartbeat,
      source: "extension",
    });
    await prisma.$executeRawUnsafe(`ALTER TABLE "RunningTimer" RENAME TO "RunningTimer_settle_fail"`);
    try {
      await expect(settleExpiredExtensionTimers(new Date(heartbeat.getTime() + 700_000))).rejects.toThrow();
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE "RunningTimer_settle_fail" RENAME TO "RunningTimer"`);
    }

    const settled = await settleExpiredExtensionTimers(new Date(heartbeat.getTime() + 700_000));
    expect(settled).toHaveLength(1);
    expect(settled[0]?.entry.endedAt).toEqual(new Date(heartbeat.getTime() + 600_000));
    expect(await getRunningTimer(userId)).toBeNull();
  });

  it("stops on timer reads, timesheet reads, and the dashboard", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    const started = await startTimer({
      userId,
      projectId: project.id,
      note: "Lazy",
      now: heartbeat,
      source: "extension",
    });
    expect(started.ok).toBe(true);
    expect(await getRunningTimer(userId)).toBeNull();
    const row = await prisma.timeEntry.findFirstOrThrow({ where: { userId } });
    expect(row.endedAt).toEqual(new Date(heartbeat.getTime() + 600_000));

    await prisma.timeEntry.update({
      where: { id: row.id },
      data: { endedAt: null, lastHeartbeatAt: heartbeat },
    });
    await prisma.runningTimer.create({ data: { id: userId, timeEntryId: row.id } });
    const entries = await listEntriesOverlapping({
      rangeStart: heartbeat,
      rangeEnd: new Date(heartbeat.getTime() + 700_000),
      userId,
    });
    expect(entries.map((entry) => entry.endedAt.toISOString())).toContain(
      new Date(heartbeat.getTime() + 600_000).toISOString(),
    );

    await prisma.timeEntry.update({
      where: { id: row.id },
      data: { endedAt: null, lastHeartbeatAt: heartbeat },
    });
    await prisma.runningTimer.create({ data: { id: userId, timeEntryId: row.id } });
    const loaded = await loadDashboard({
      role: "admin",
      now: new Date(heartbeat.getTime() + 700_000),
    });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    expect(loaded.dashboard.online.find((person) => person.userId === userId)?.working).toBe(false);
    expect((await prisma.timeEntry.findUniqueOrThrow({ where: { id: row.id } })).endedAt).toEqual(
      new Date(heartbeat.getTime() + 600_000),
    );
  });

  it("lets a new timer start after the previous extension timer has expired", async () => {
    const project = await makeProject();
    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    await startTimer({
      userId,
      projectId: project.id,
      note: "Old",
      now: heartbeat,
      source: "extension",
    });
    const next = new Date(heartbeat.getTime() + 700_000);
    const started = await startTimer({
      userId,
      projectId: project.id,
      note: "New",
      now: next,
      source: "web",
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.timer.note).toBe("New");
    const rows = await prisma.timeEntry.findMany({ orderBy: { startedAt: "asc" } });
    expect(rows[0]?.endedAt).toEqual(new Date(heartbeat.getTime() + 600_000));
    expect(rows[1]?.endedAt).toBeNull();
    expect(rows[1]?.lastHeartbeatAt).toBeNull();
  });

  it("heartbeats and stops through the timer API", async () => {
    const project = await makeProject();
    const extension = await createExtensionSession({ userId, label: "Chrome" });
    const bearer = { authorization: `Bearer ${extension.accessToken}` };
    const started = await startRoute(
      jsonPost("http://127.0.0.1:3000/api/timer/start", { projectId: project.id, note: "Chrome" }, bearer),
    );
    expect(started.status).toBe(201);
    const startedRow = await prisma.timeEntry.findFirstOrThrow({ where: { userId } });
    expect(startedRow.lastHeartbeatAt).not.toBeNull();

    const session = await createSession(userId);
    const cookie = { cookie: `${SESSION_COOKIE}=${session.cookie}` };
    const web = await startRoute(
      jsonPost(
        "http://127.0.0.1:3000/api/timer/start",
        { projectId: project.id },
        cookie,
      ),
    );
    expect(web.status).toBe(409);

    const beat = await heartbeatRoute(
      jsonPost("http://127.0.0.1:3000/api/timer/heartbeat", {}, bearer),
    );
    expect(beat.status).toBe(200);
    expect(await beat.json()).toMatchObject({ timer: { id: startedRow.id, note: "Chrome" } });

    const clicked = new Date(Date.now() + 1_500);
    await prisma.timeEntry.update({
      where: { id: startedRow.id },
      data: { startedAt: new Date(clicked.getTime() - 5_000), lastHeartbeatAt: clicked },
    });
    const manual = await stopRoute(jsonPost("http://127.0.0.1:3000/api/timer/stop", {}, bearer));
    expect(manual.status).toBe(200);
    const manualBody = (await manual.json()) as { entry: { endedAt: string } };
    const manualEnded = new Date(manualBody.entry.endedAt).getTime();
    expect(Math.abs(manualEnded - Date.now())).toBeLessThan(5_000);
    expect(manualEnded).not.toBe(clicked.getTime() + 600_000);

    const heartbeat = new Date("2026-10-09T15:00:00.000Z");
    const expired = await prisma.timeEntry.create({
      data: {
        projectId: project.id,
        userId,
        startedAt: heartbeat,
        endedAt: null,
        billable: true,
        note: "Expired",
        source: "timer",
        lastHeartbeatAt: heartbeat,
      },
    });
    await prisma.runningTimer.create({ data: { id: userId, timeEntryId: expired.id } });
    const current = await getTimer(new Request("http://127.0.0.1:3000/api/timer", { headers: bearer }));
    expect(current.status).toBe(200);
    expect(await current.json()).toEqual({ timer: null });
    expect((await prisma.timeEntry.findUniqueOrThrow({ where: { id: expired.id } })).endedAt).toEqual(
      new Date(heartbeat.getTime() + 600_000),
    );

    const rejected = await heartbeatRoute(
      new Request("http://127.0.0.1:3000/api/timer/heartbeat", {
        method: "POST",
        headers: { ...bearer, "content-type": "application/json" },
        body: "{",
      }),
    );
    expect(rejected.status).toBe(400);
  });
});
