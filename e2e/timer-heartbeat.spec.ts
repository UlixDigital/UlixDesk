import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { signIn } from "./auth";
import { e2eEmail } from "./env";

const prisma = new PrismaClient();
const TIMEOUT_MS = 600_000;

test.afterAll(async () => {
  await prisma.$disconnect();
});

test.beforeEach(async () => {
  await prisma.runningTimer.deleteMany();
  await prisma.timeEntry.deleteMany({ where: { note: { startsWith: "heartbeat-e2e" } } });
});

async function owner() {
  return prisma.user.findUniqueOrThrow({ where: { email: e2eEmail } });
}

async function project() {
  return prisma.project.create({
    data: { name: `Heartbeat ${Date.now()}`, billable: true },
  });
}

async function running(input: {
  userId: string;
  projectId: string;
  note: string;
  startedAt: Date;
  lastHeartbeatAt: Date | null;
}) {
  const entry = await prisma.timeEntry.create({
    data: {
      projectId: input.projectId,
      userId: input.userId,
      startedAt: input.startedAt,
      endedAt: null,
      billable: true,
      note: input.note,
      source: "timer",
      lastHeartbeatAt: input.lastHeartbeatAt,
    },
  });
  await prisma.runningTimer.create({ data: { id: input.userId, timeEntryId: entry.id } });
  return entry;
}

test("lazy reads stop an extension timer at the heartbeat plus 10 minutes", async ({ browser }) => {
  const user = await owner();
  const clientProject = await project();
  const heartbeat = new Date(Date.now() - 11 * 60 * 1000);
  const entry = await running({
    userId: user.id,
    projectId: clientProject.id,
    note: "heartbeat-e2e-lazy",
    startedAt: new Date(heartbeat.getTime() - 60_000),
    lastHeartbeatAt: heartbeat,
  });
  const context = await browser.newContext();
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    const current = await page.request.get("/api/timer");
    expect(current.status()).toBe(200);
    expect(await current.json()).toEqual({ timer: null });
    const row = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(row.endedAt?.toISOString()).toBe(new Date(heartbeat.getTime() + TIMEOUT_MS).toISOString());

    const web = await running({
      userId: user.id,
      projectId: clientProject.id,
      note: "heartbeat-e2e-web",
      startedAt: new Date(Date.now() - 11 * 60 * 1000),
      lastHeartbeatAt: null,
    });
    const still = await page.request.get("/api/timer");
    expect(still.ok()).toBe(true);
    expect((await still.json()).timer.id).toBe(web.id);
    expect((await prisma.timeEntry.findUniqueOrThrow({ where: { id: web.id } })).endedAt).toBeNull();

    await prisma.timeEntry.update({
      where: { id: web.id },
      data: { endedAt: null, lastHeartbeatAt: heartbeat, note: "heartbeat-e2e-dashboard" },
    });
    const dashboard = await page.request.get("/api/dashboard");
    expect(dashboard.status()).toBe(200);
    expect((await prisma.timeEntry.findUniqueOrThrow({ where: { id: web.id } })).endedAt?.toISOString()).toBe(
      new Date(heartbeat.getTime() + TIMEOUT_MS).toISOString(),
    );
  } finally {
    await context.close();
  }
});

test("a heartbeat before 10 minutes keeps the timer, and a later one does not revive it", async ({ browser }) => {
  const user = await owner();
  const clientProject = await project();
  const heartbeat = new Date(Date.now() - 4 * 60 * 1000);
  const entry = await running({
    userId: user.id,
    projectId: clientProject.id,
    note: "heartbeat-e2e-reopen",
    startedAt: new Date(heartbeat.getTime() - 60_000),
    lastHeartbeatAt: heartbeat,
  });
  const context = await browser.newContext();
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    const beat = await page.request.post("/api/timer/heartbeat", {
      data: {},
      headers: { "content-type": "application/json" },
    });
    expect(beat.status()).toBe(200);
    expect((await beat.json()).timer.id).toBe(entry.id);
    const fresh = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(fresh.endedAt).toBeNull();
    expect(fresh.lastHeartbeatAt).not.toBeNull();
    expect(Date.now() - (fresh.lastHeartbeatAt?.getTime() ?? 0)).toBeLessThan(15_000);

    const expiredAt = new Date(Date.now() - 11 * 60 * 1000);
    await prisma.timeEntry.update({
      where: { id: entry.id },
      data: { lastHeartbeatAt: expiredAt },
    });
    const late = await page.request.post("/api/timer/heartbeat", {
      data: {},
      headers: { "content-type": "application/json" },
    });
    expect(late.ok()).toBe(true);
    expect((await late.json()).timer).toBeNull();
    const row = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(row.endedAt?.toISOString()).toBe(new Date(expiredAt.getTime() + TIMEOUT_MS).toISOString());
  } finally {
    await context.close();
  }
});

test("a manual stop still ends at the click while the heartbeat is fresh", async ({ browser }) => {
  const user = await owner();
  const clientProject = await project();
  const startedAt = new Date(Date.now() - 5_000);
  await running({
    userId: user.id,
    projectId: clientProject.id,
    note: "heartbeat-e2e-manual",
    startedAt,
    lastHeartbeatAt: new Date(),
  });
  const context = await browser.newContext();
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    const stopped = await page.request.post("/api/timer/stop", {
      data: {},
      headers: { "content-type": "application/json" },
    });
    expect(stopped.status()).toBe(200);
    const body = (await stopped.json()) as { entry: { endedAt: string } };
    const endedAt = new Date(body.entry.endedAt).getTime();
    expect(Math.abs(endedAt - Date.now())).toBeLessThan(10_000);
    expect(endedAt - startedAt.getTime()).toBeLessThan(60_000);
  } finally {
    await context.close();
  }
});

test("opening the timesheet stops an expired extension timer", async ({ browser }) => {
  const user = await owner();
  const clientProject = await project();
  const heartbeat = new Date(Date.now() - 11 * 60 * 1000);
  const entry = await running({
    userId: user.id,
    projectId: clientProject.id,
    note: "heartbeat-e2e-page",
    startedAt: new Date(heartbeat.getTime() - 60_000),
    lastHeartbeatAt: heartbeat,
  });
  const context = await browser.newContext();
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await page.goto("/timesheets");
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
    await expect(page.getByText("Choose a project to start the timer.")).toBeVisible();
    const row = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(row.endedAt?.toISOString()).toBe(new Date(heartbeat.getTime() + TIMEOUT_MS).toISOString());
  } finally {
    await context.close();
  }
});

test("the first dashboard render hides an expired extension timer", async ({ browser }) => {
  const user = await owner();
  const clientProject = await project();
  const heartbeat = new Date(Date.now() - 11 * 60 * 1000);
  const entry = await running({
    userId: user.id,
    projectId: clientProject.id,
    note: "heartbeat-e2e-dashboard-first",
    startedAt: new Date(heartbeat.getTime() - 60_000),
    lastHeartbeatAt: heartbeat,
  });
  const context = await browser.newContext();
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Stop", exact: true })).toHaveCount(0);
    await expect(page.locator("header[aria-label='Timer']")).toHaveCount(0);
    const row = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
    expect(row.endedAt?.toISOString()).toBe(new Date(heartbeat.getTime() + TIMEOUT_MS).toISOString());
  } finally {
    await context.close();
  }
});

test("the server sweeper stops an expired extension timer without a read", async () => {
  test.setTimeout(50_000);
  const user = await owner();
  const clientProject = await project();
  const heartbeat = new Date(Date.now() - 11 * 60 * 1000);
  const entry = await running({
    userId: user.id,
    projectId: clientProject.id,
    note: "heartbeat-e2e-sweeper",
    startedAt: new Date(heartbeat.getTime() - 60_000),
    lastHeartbeatAt: heartbeat,
  });
  await expect
    .poll(
      async () => {
        const row = await prisma.timeEntry.findUnique({ where: { id: entry.id } });
        return row?.endedAt?.toISOString() ?? "";
      },
      { timeout: 40_000, intervals: [1_000] },
    )
    .toBe(new Date(heartbeat.getTime() + TIMEOUT_MS).toISOString());
});
