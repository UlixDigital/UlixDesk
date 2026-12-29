import { PrismaClient } from "@prisma/client";
import { expect, test, type Page, type Route } from "@playwright/test";
import { signIn } from "./auth";
import { e2eDatabaseUrl, e2eOrigin } from "./env";

if (process.env.DATABASE_URL !== e2eDatabaseUrl) {
  throw new Error(`e2e must use ${e2eDatabaseUrl}, got ${process.env.DATABASE_URL ?? "(unset)"}`);
}

const prisma = new PrismaClient();
const HOUR = 60 * 60 * 1000;
const PROJECT = "E2E Stop Save Project";

let projectId = "";
let errors: string[] = [];

async function clearEntries() {
  await prisma.runningTimer.deleteMany({});
  await prisma.timeEntry.deleteMany({ where: { projectId } });
}

function entries() {
  return prisma.timeEntry.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } });
}

function isAction(route: Route) {
  const request = route.request();
  return request.method() === "POST" && Boolean(request.headers()["next-action"]);
}

const header = (page: Page) => page.getByRole("banner", { name: "Timer" });
const panel = (page: Page) => page.getByRole("region", { name: "Stopped timer" });

async function startAnHourAgo(page: Page) {
  await page.goto("/timesheets");
  await header(page).locator("#timer-project").selectOption(projectId);
  await header(page).getByRole("button", { name: "Start", exact: true }).click();
  await expect(header(page).getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  const running = await prisma.runningTimer.findFirstOrThrow();
  await prisma.timeEntry.update({
    where: { id: running.timeEntryId },
    data: { startedAt: new Date(Date.now() - HOUR) },
  });
  await page.reload();
  await expect(header(page)).toContainText("01:00:");
  return running.timeEntryId;
}

test.beforeAll(async () => {
  const project = await prisma.project.create({ data: { name: PROJECT, billable: true } });
  projectId = project.id;
});

test.afterAll(async () => {
  await clearEntries();
  await prisma.project.delete({ where: { id: projectId } });
  await prisma.$disconnect();
});

test.beforeEach(async ({ context, page }) => {
  await clearEntries();
  await signIn(context, prisma);
  await context.addCookies([
    { name: "ulixdesk-timezone", value: "Asia/Colombo", url: e2eOrigin },
  ]);
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    // Requests the tests abort on purpose are logged by the browser itself.
    if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
      errors.push(message.text());
    }
  });
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test("Stop shows progress at once and repeat clicks cannot reset the timer", async ({ page }) => {
  const entryId = await startAnHourAgo(page);
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let stops = 0;
  await page.route("**/*", async (route) => {
    if (!isAction(route)) return route.fallback();
    stops += 1;
    await held;
    await route.continue();
  });

  await header(page).getByRole("button", { name: "Stop", exact: true }).dblclick();
  const stopping = header(page).getByRole("button", { name: "Stopping…" });
  await expect(stopping).toBeDisabled();
  await expect(header(page).getByText("Saving your time…")).toBeVisible();
  const elapsed = header(page).locator("p.font-mono");
  const frozen = await elapsed.textContent();
  await stopping.click({ force: true });
  await page.waitForTimeout(1_500);
  await expect(elapsed).toHaveText(frozen ?? "");
  expect(stops).toBe(1);

  release();
  await expect(panel(page).getByText("Timer stopped and saved")).toBeVisible();
  await expect(panel(page)).toContainText("01:00:");
  await expect(header(page).getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
  await expect(header(page)).not.toContainText("00:00:0");

  const rows = await entries();
  expect(rows.map((row) => row.id)).toEqual([entryId]);
  expect(rows[0]!.endedAt!.getTime() - rows[0]!.startedAt.getTime()).toBeGreaterThanOrEqual(HOUR);
  expect(await prisma.runningTimer.count()).toBe(0);
});

test("Save and exit persists time and notes, and the next Start is a new session", async ({ page }) => {
  const firstId = await startAnHourAgo(page);
  await header(page).getByRole("button", { name: "Stop", exact: true }).click();
  await panel(page).getByLabel("Notes").fill("Fixed the invoice header");
  await panel(page).getByRole("button", { name: "Save and exit" }).click();
  await expect(header(page).getByText(/Saved to your timesheet: 01:00:\d\d on/)).toBeVisible();

  await page.reload();
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByRole("main")).toContainText("Fixed the invoice header");
  const [saved] = await entries();
  expect(saved).toMatchObject({ id: firstId, note: "Fixed the invoice header" });
  expect(saved!.endedAt!.getTime() - saved!.startedAt.getTime()).toBeGreaterThanOrEqual(HOUR);
  expect(await prisma.runningTimer.count()).toBe(0);

  await header(page).locator("#timer-project").selectOption(projectId);
  await header(page).getByRole("button", { name: "Start", exact: true }).click();
  await expect(header(page).getByRole("button", { name: "Stop", exact: true })).toBeVisible();
  await expect(header(page)).toContainText("00:00:");
  const rows = await entries();
  expect(rows).toHaveLength(2);
  expect(rows[0]).toEqual(saved);
  expect(rows[1]).toMatchObject({ endedAt: null, note: null });
});

test("a failed save keeps the note and time until it succeeds", async ({ page }) => {
  const entryId = await startAnHourAgo(page);
  await header(page).getByRole("button", { name: "Stop", exact: true }).click();
  await panel(page).getByLabel("Notes").fill("Typed while offline");

  const block = async (route: Route) => (isAction(route) ? route.abort() : route.fallback());
  await page.route("**/*", block);
  await panel(page).getByRole("button", { name: "Save and exit" }).click();
  await expect(panel(page).getByRole("alert")).toContainText("Couldn't save your note.");
  await expect(panel(page).getByLabel("Notes")).toHaveValue("Typed while offline");
  await expect(panel(page)).toContainText("01:00:");

  await page.reload();
  await expect(panel(page).getByLabel("Notes")).toHaveValue("Typed while offline");
  await expect(panel(page)).toContainText("01:00:");
  expect((await entries())[0]!.note).toBeNull();

  await page.unroute("**/*", block);
  await panel(page).getByRole("button", { name: "Save and exit" }).click();
  await expect(panel(page)).toHaveCount(0);
  expect((await entries())[0]).toMatchObject({ id: entryId, note: "Typed while offline" });
});

test("a failed Stop leaves the timer running and says so", async ({ page }) => {
  await startAnHourAgo(page);
  await page.route("**/*", async (route) => (isAction(route) ? route.abort() : route.fallback()));
  await header(page).getByRole("button", { name: "Stop", exact: true }).click();
  await expect(header(page).getByRole("alert")).toContainText("the stop isn't confirmed");
  await expect(header(page)).toContainText("01:00:");
  await expect(header(page).getByRole("button", { name: "Stop", exact: true })).toBeEnabled();
  expect(await prisma.runningTimer.count()).toBe(1);
});

test("Stop on the owner dashboard keeps the confirmation on screen", async ({ page }) => {
  await startAnHourAgo(page);
  await page.goto("/dashboard");
  await header(page).getByRole("button", { name: "Stop", exact: true }).click();
  await expect(panel(page).getByText("Timer stopped and saved")).toBeVisible();
  await panel(page).getByRole("button", { name: "Save and exit" }).click();
  await expect(header(page).getByText(/Saved to your timesheet: 01:00:\d\d on/)).toBeVisible();
});
