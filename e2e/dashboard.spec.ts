import { mkdir } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";
import { todayInTimeZone, zonedDayStart } from "../src/lib/time-zone";

const zone = "Asia/Colombo";
const prisma = new PrismaClient();

type Seed = {
  mayaEmail: string;
  jonahEmail: string;
  adminEmail: string;
  clientId: string;
  projectIds: string[];
  userIds: string[];
  previousZone: string | null;
  hadSettings: boolean;
};

let seed: Seed;

function todayEntry(minutes: number) {
  const today = todayInTimeZone(zone);
  const start = zonedDayStart(today, zone);
  const endMs = Math.min(Date.now() - 1000, start.getTime() + minutes * 60 * 1000);
  const end = new Date(Math.max(endMs, start.getTime() + 1000));
  return { startedAt: start, endedAt: end };
}

test.beforeAll(async () => {
  const existing = await prisma.workspaceSettings.findUnique({ where: { id: "workspace" } });
  await prisma.workspaceSettings.upsert({
    where: { id: "workspace" },
    update: { timeZone: zone },
    create: { id: "workspace", timeZone: zone },
  });
  const maya = await prisma.user.create({
    data: { email: "maya-dash@ulix.test", name: "Maya Chen", role: "member", passwordHash: "unused" },
  });
  const jonah = await prisma.user.create({
    data: { email: "jonah-dash@ulix.test", name: "Jonah Ellis", role: "member", passwordHash: "unused" },
  });
  const admin = await prisma.user.create({
    data: { email: "riley-dash@ulix.test", name: "Riley Admin", role: "admin", passwordHash: "unused" },
  });
  const client = await prisma.client.create({ data: { name: "Northwind", currency: "USD" } });
  const website = await prisma.project.create({
    data: { name: "Website Coding", billable: true, clientId: client.id },
  });
  const design = await prisma.project.create({
    data: { name: "Design Mockups", billable: true, clientId: client.id },
  });
  const owner = await prisma.user.findFirstOrThrow({ where: { role: "owner" } });
  const todo = await prisma.todo.create({
    data: {
      projectId: website.id,
      title: "Homepage hero",
      status: "open",
      createdById: owner.id,
      assignees: { create: [{ userId: maya.id }] },
    },
  });
  const tracked = todayEntry(45);
  await prisma.timeEntry.create({
    data: {
      projectId: website.id,
      userId: maya.id,
      todoId: todo.id,
      startedAt: new Date(Date.now() - 5 * 60 * 1000),
      endedAt: null,
      billable: true,
      source: "timer",
    },
  });
  await prisma.timeEntry.create({
    data: {
      projectId: design.id,
      userId: jonah.id,
      note: "Logo exploration",
      startedAt: tracked.startedAt,
      endedAt: tracked.endedAt,
      billable: true,
      source: "manual",
    },
  });
  seed = {
    mayaEmail: maya.email,
    jonahEmail: jonah.email,
    adminEmail: admin.email,
    clientId: client.id,
    projectIds: [website.id, design.id],
    userIds: [maya.id, jonah.id, admin.id],
    previousZone: existing?.timeZone ?? null,
    hadSettings: existing !== null,
  };
});

test.afterAll(async () => {
  const emails = ["maya-dash@ulix.test", "jonah-dash@ulix.test", "riley-dash@ulix.test"];
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  const userIds = users.map((user) => user.id);
  const projects = await prisma.project.findMany({
    where: { name: { in: ["Website Coding", "Design Mockups", "Beacon Redesign"] } },
    select: { id: true, clientId: true },
  });
  const projectIds = projects.map((project) => project.id);
  if (projectIds.length > 0) {
    await prisma.timeEntry.deleteMany({ where: { projectId: { in: projectIds } } });
    await prisma.todo.deleteMany({ where: { projectId: { in: projectIds } } });
    await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  }
  const clientIds = [...new Set(projects.map((project) => project.clientId).filter((id): id is string => Boolean(id)))];
  if (clientIds.length > 0) await prisma.client.deleteMany({ where: { id: { in: clientIds } } });
  if (userIds.length > 0) {
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
  if (seed?.hadSettings && seed.previousZone) {
    await prisma.workspaceSettings.update({
      where: { id: "workspace" },
      data: { timeZone: seed.previousZone },
    });
  }
  await prisma.$disconnect();
});

function expectNoScores(text: string) {
  expect(text).not.toMatch(/\d+(\.\d+)?\s*%/);
  expect(text).not.toMatch(/\b(idle|productivity|screenshot|organization)\b/i);
  expect(text).not.toMatch(/\$|\bUSD\b/);
}

function timerBar(page: Page) {
  return page.locator("header[aria-label='Timer']");
}

async function expectIdleTimer(page: Page) {
  const bar = timerBar(page);
  await expect(bar).toBeVisible();
  await expect(bar.getByLabel("Project")).toBeVisible();
  await expect(bar.getByText("Choose a project to start the timer.")).toBeVisible();
  await expect(bar.getByRole("button", { name: "Start", exact: true })).toBeVisible();
}

async function expectNoIdleTimer(page: Page) {
  await expect(timerBar(page)).toHaveCount(0);
  await expect(page.locator("#timer-project")).toHaveCount(0);
  await expect(page.getByText("Choose a project to start the timer.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("timer-todo-picker")).toHaveCount(0);
}

async function expectRunningTimer(page: Page) {
  const bar = timerBar(page);
  await expect(bar).toBeVisible();
  await expect(bar.getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await expect(bar.getByText("Website Coding")).toBeVisible();
  await expect(bar.getByLabel("Project")).toHaveCount(0);
  await expect(bar.getByText("Choose a project to start the timer.")).toHaveCount(0);
  await expect(bar.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
  await expect(page.getByTestId("timer-todo-picker")).toHaveCount(0);
}

async function shot(page: Page, name: string) {
  const dir = process.env.ULIXDESK_E2E_ARTIFACTS;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}`, fullPage: true });
}

function clockSeconds(clock: string) {
  const match = /^(\d+):(\d{2}):(\d{2})$/.exec(clock.trim());
  if (!match) throw new Error(`Expected H:MM:SS, got ${clock}`);
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

async function weekClocks(page: Page) {
  return page.evaluate(() => {
    const read = (attribute: string) =>
      [...document.querySelectorAll(`[${attribute}]`)].map((node) => ({
        id: node.getAttribute(attribute),
        text: (node.textContent ?? "").trim(),
      }));
    return { table: read("data-week-hours"), phone: read("data-phone-week") };
  });
}

test("an owner lands on the dashboard and can refresh it", async ({ page }) => {
  await signIn(page.context(), prisma);
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.getByText("Last updated just now")).toBeVisible();
  await expect(page.getByRole("link", { name: "Overview", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Clients", exact: true })).toBeVisible();
  await expect(page.getByText("Worked today")).toBeVisible();
  await expect(page.getByText("Projects worked")).toBeVisible();
  await expect(page.getByText("Worked this week")).toBeVisible();
  await expect(page.getByText(/vs yesterday/)).toBeVisible();
  await expect(page.getByText(/vs last week/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Who's online" })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "This week by day" })).toBeVisible();
  await expect(page.getByText("Last updated just now")).toBeVisible();
  const maya = page.getByRole("row", { name: /Maya Chen/ });
  await expect(maya).toContainText("Working");
  await expect(maya).toContainText("Website Coding");
  await expect(maya).toContainText("Northwind");
  await expect(maya).toContainText("Homepage hero");
  const jonah = page.getByRole("row", { name: /Jonah Ellis/ });
  await expect(jonah).toContainText("Not working");
  await expect(jonah).toContainText("Design Mockups");
  await expect(jonah).toContainText("Logo exploration");
  await expect(page.getByRole("heading", { name: "Current project activity" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View report" })).toHaveAttribute("href", "/reports");
  expectNoScores(await page.locator("#main-content").innerText());

  const api = await page.request.get("/api/dashboard");
  expect(api.status()).toBe(200);

  const beacon = await prisma.project.create({
    data: { name: "Beacon Redesign", billable: true, clientId: seed.clientId },
  });
  seed.projectIds.push(beacon.id);
  const tracked = todayEntry(20);
  await prisma.timeEntry.create({
    data: {
      projectId: beacon.id,
      userId: (await prisma.user.findUniqueOrThrow({ where: { email: seed.jonahEmail } })).id,
      note: "Refresh check",
      startedAt: tracked.startedAt,
      endedAt: tracked.endedAt,
      billable: true,
      source: "manual",
    },
  });

  const response = page.waitForResponse((result) => result.url().includes("/api/dashboard") && result.ok());
  await page.getByRole("button", { name: "Refresh" }).click();
  await response;
  await expect(page.locator("#project-activity").getByText("Beacon Redesign")).toBeVisible();
  await expect(page.getByText("Last updated")).toBeVisible();
  expectNoScores(await page.locator("#main-content").innerText());
});

test("owner phone widths show this week's hours without sideways scrolling", async ({ page }) => {
  await signIn(page.context(), prisma);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.locator("#whos-online table")).toBeVisible();
  await expect(page.locator("#whos-online ul")).toBeHidden();
  for (const name of ["Member", "Status", "Project", "Client", "To-do", "Today", "This week"]) {
    await expect(page.getByRole("columnheader", { name, exact: true })).toBeVisible();
  }
  const hiddenOnDesktop = await page.locator("[data-phone-week]").evaluateAll((nodes) =>
    nodes.every((node) => {
      const list = node.closest("ul");
      return list !== null && getComputedStyle(list).display === "none";
    }),
  );
  expect(hiddenOnDesktop).toBe(true);

  const clocks = await weekClocks(page);
  expect(clocks.phone.length).toBe(clocks.table.length);
  expect(clocks.phone.length).toBeGreaterThan(0);
  const tableById = new Map(clocks.table.map((row) => [row.id, row.text]));
  for (const row of clocks.phone) expect(row.text).toBe(tableById.get(row.id));

  const maya = await prisma.user.findUniqueOrThrow({ where: { email: seed.mayaEmail } });
  const entries = await prisma.timeEntry.findMany({ where: { userId: maya.id } });
  expect(entries.some((entry) => entry.endedAt === null)).toBe(true);
  const closedSeconds = entries.reduce((total, entry) => {
    if (!entry.endedAt) return total;
    return total + Math.max(0, entry.endedAt.getTime() - entry.startedAt.getTime()) / 1000;
  }, 0);
  const mayaClock = clocks.table.find((row) => row.id === maya.id)?.text ?? "";
  expect(clockSeconds(mayaClock)).toBeGreaterThan(closedSeconds);
  expect(clocks.phone.find((row) => row.id === maya.id)?.text).toBe(mayaClock);

  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const boxes = await page.locator("[data-phone-week]").evaluateAll((nodes) =>
      nodes.map((node) => {
        const rect = node.getBoundingClientRect();
        return {
          display: getComputedStyle(node).display,
          left: rect.left,
          right: rect.right,
          text: (node.textContent ?? "").trim(),
          labelled: (node.parentElement?.textContent ?? "").includes("This week"),
        };
      }),
    );
    await expect(page.locator("#whos-online ul")).toBeVisible();
    await expect(page.locator("#whos-online table")).toBeHidden();
    expect(boxes.length).toBe(clocks.phone.length);
    for (const box of boxes) {
      expect(box.display).not.toBe("none");
      expect(box.labelled).toBe(true);
      expect(box.text).toMatch(/^\d+:\d{2}:\d{2}$/);
      expect(box.left).toBeGreaterThanOrEqual(-1);
      expect(box.right).toBeLessThanOrEqual(width + 1);
    }
    const overflow = await page.evaluate(() => {
      const section = document.querySelector("#whos-online") as HTMLElement;
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        section: section.scrollWidth - section.clientWidth,
      };
    });
    expect(overflow.page).toBeLessThanOrEqual(1);
    expect(overflow.section).toBeLessThanOrEqual(1);
    const resized = await weekClocks(page);
    for (const row of resized.phone) expect(row.text).toBe(tableById.get(row.id));
  }

  expectNoScores(await page.locator("#main-content").innerText());

  for (const path of ["/clients", "/reports"]) {
    await page.goto(path);
    const width = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(width.scrollWidth).toBeLessThanOrEqual(width.innerWidth);
  }
});

test("an admin sees the same dashboard", async ({ page }) => {
  await signIn(page.context(), prisma, seed.adminEmail);
  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  const maya = page.getByRole("row", { name: /Maya Chen/ });
  await expect(maya).toContainText("Working");
  await expect(maya).toContainText("Northwind");
  expectNoScores(await page.locator("#main-content").innerText());
});

test("a member keeps the clients landing and cannot read the dashboard", async ({ page }) => {
  await signIn(page.context(), prisma, seed.mayaEmail);
  await page.goto("/");
  await expect(page).toHaveURL(/\/clients$/);
  await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Overview", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Clients", exact: true })).toBeVisible();

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/clients$/);
  await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toHaveCount(0);

  const api = await page.request.get("/api/dashboard");
  expect(api.status()).toBe(403);
  const body = await api.json();
  expect(body).toMatchObject({ code: "FORBIDDEN" });
  expect(JSON.stringify(body)).not.toContain("Jonah Ellis");
  expect(JSON.stringify(body)).not.toContain("Website Coding");
});

test("an owner dashboard hides the idle timer and other pages keep it", async ({ page }) => {
  await signIn(page.context(), prisma);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expectNoIdleTimer(page);
  await expect(page.getByRole("columnheader", { name: "This week", exact: true })).toBeVisible();
  await shot(page, "owner-dashboard-1280-idle.png");

  await page.setViewportSize({ width: 390, height: 844 });
  const maya = page.locator("#whos-online li").filter({ hasText: "Maya Chen" });
  await expect(maya.getByText("This week", { exact: true })).toBeVisible();
  await expect(maya.locator("[data-phone-week]")).toBeVisible();
  await expectNoIdleTimer(page);
  await shot(page, "owner-dashboard-390-idle.png");

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/clients");
  await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
  await expectIdleTimer(page);

  await page.goto("/projects");
  await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
  await expectIdleTimer(page);
});

test("an owner dashboard keeps a running timer and Stop", async ({ page }) => {
  const owner = await prisma.user.findFirstOrThrow({ where: { role: "owner" } });
  const existing = await prisma.runningTimer.findUnique({ where: { id: owner.id } });
  if (existing) {
    await prisma.runningTimer.delete({ where: { id: owner.id } });
    await prisma.timeEntry.delete({ where: { id: existing.timeEntryId } }).catch(() => undefined);
  }
  const entry = await prisma.timeEntry.create({
    data: {
      projectId: seed.projectIds[0],
      userId: owner.id,
      startedAt: new Date(Date.now() - 2 * 60 * 1000),
      endedAt: null,
      billable: true,
      source: "timer",
    },
  });
  await prisma.runningTimer.create({ data: { id: owner.id, timeEntryId: entry.id } });

  try {
    await signIn(page.context(), prisma);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/dashboard");
    await expectRunningTimer(page);
    await expect(page.getByRole("columnheader", { name: "This week", exact: true })).toBeVisible();
    await shot(page, "owner-dashboard-1280-running.png");

    await page.setViewportSize({ width: 390, height: 844 });
    await expectRunningTimer(page);
    const maya = page.locator("#whos-online li").filter({ hasText: "Maya Chen" });
    await expect(maya.getByText("This week", { exact: true })).toBeVisible();
    await expect(maya.locator("[data-phone-week]")).toBeVisible();
    await shot(page, "owner-dashboard-390-running.png");
  } finally {
    await prisma.runningTimer.deleteMany({ where: { timeEntryId: entry.id } });
    await prisma.timeEntry.delete({ where: { id: entry.id } }).catch(() => undefined);
  }
});

test("admin, manager, and member keep the timer", async ({ browser }) => {
  const manager = await prisma.user.create({
    data: { email: "morgan-dash@ulix.test", name: "Morgan Manager", role: "manager", passwordHash: "unused" },
  });

  async function openAs(email: string, path: string) {
    const context = await browser.newContext();
    await signIn(context, prisma, email);
    const page = await context.newPage();
    await page.goto(path);
    return { context, page };
  }

  try {
    const admin = await openAs(seed.adminEmail, "/dashboard");
    try {
      await expect(admin.page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      await expectIdleTimer(admin.page);
    } finally {
      await admin.context.close();
    }

    const managerPage = await openAs(manager.email, "/dashboard");
    try {
      await expect(managerPage.page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      await expectIdleTimer(managerPage.page);
    } finally {
      await managerPage.context.close();
    }

    const member = await openAs(seed.mayaEmail, "/clients");
    try {
      await expect(member.page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
      await expectIdleTimer(member.page);
      await member.page.goto("/dashboard");
      await expect(member.page).toHaveURL(/\/clients$/);
      await expectIdleTimer(member.page);
      await expect(member.page.getByRole("heading", { name: "Dashboard", exact: true })).toHaveCount(0);
    } finally {
      await member.context.close();
    }
  } finally {
    await prisma.session.deleteMany({ where: { userId: manager.id } });
    await prisma.user.delete({ where: { id: manager.id } });
  }
});
