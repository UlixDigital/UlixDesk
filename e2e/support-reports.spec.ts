import "./env";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { createPortalToken, hashPortalToken, PORTAL_SESSION_COOKIE } from "../src/lib/portal-session";
import { signIn } from "./auth";
import { e2eOrigin } from "./env";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PREFIX = "support-report";

test.use({ timezoneId: "Asia/Colombo", viewport: { width: 1280, height: 800 } });

const prisma = new PrismaClient();
const ids = { agent: "", empty: "", customer: "", project: "", board: "", waiting: "" };
const emails = {
  dark: `${PREFIX}-dark@ulix.test`,
  light: `${PREFIX}-light@ulix.test`,
  manager: `${PREFIX}-manager@ulix.test`,
  member: `${PREFIX}-member@ulix.test`,
};

test.beforeAll(async () => {
  const user = (email: string, name: string, role: "admin" | "manager" | "member", themePreference = "dark") =>
    prisma.user.create({ data: { email, name, role, passwordHash: "unused", themePreference } });
  const admin = await user(emails.dark, "Ada Admin", "admin");
  await user(emails.light, "Lee Admin", "admin", "light");
  await user(emails.manager, "Mia Manager", "manager");
  await user(emails.member, "Max Member", "member");
  ids.agent = (await user(`${PREFIX}-agent@ulix.test`, "Report Agent", "member")).id;
  ids.empty = (await user(`${PREFIX}-empty@ulix.test`, "Idle Agent", "member")).id;
  ids.customer = (
    await prisma.deskCustomer.create({
      data: { email: `${PREFIX}-customer@ulix.test`, name: "Dinuka Silva", company: "Lanka Freight", passwordHash: "unused" },
    })
  ).id;

  const now = Date.now();
  const ticket = (
    summary: string,
    status: "OPEN" | "CUSTOMER_RESPONDED" | "WAITING_FOR_CUSTOMER" | "COMPLETED",
    age: number,
    times: { response?: number; resolve?: number } = {},
  ) => {
    const createdAt = now - age;
    return prisma.deskTicket.create({
      data: {
        summary,
        status,
        reporterEmail: `${PREFIX}-customer@ulix.test`,
        customerId: ids.customer,
        assigneeId: ids.agent,
        createdById: admin.id,
        createdAt: new Date(createdAt),
        firstRespondedAt: times.response ? new Date(createdAt + times.response) : null,
        resolvedAt: times.resolve ? new Date(createdAt + times.resolve) : null,
      },
    });
  };
  await ticket("Invoice PDF cuts off the last line", "OPEN", 30 * HOUR);
  await ticket("Contact form returns an error", "OPEN", 5 * HOUR);
  await ticket("Where do I change my billing email?", "CUSTOMER_RESPONDED", 2 * HOUR);
  ids.waiting = (await ticket("Please send the new logo file", "WAITING_FOR_CUSTOMER", 6 * HOUR, { response: HOUR })).id;
  await ticket("Booking calendar shows the wrong day", "COMPLETED", 3 * DAY, { response: 2 * HOUR, resolve: 10 * HOUR });
  await ticket("=2+2 formula subject", "COMPLETED", 4 * DAY, { response: HOUR, resolve: 20 * HOUR });

  // Neither of these may ever reach the report.
  const project = await prisma.project.create({ data: { name: `${PREFIX} project` } });
  ids.project = project.id;
  await prisma.todo.create({ data: { projectId: project.id, title: "Board task only", createdById: admin.id } });
  const board = await prisma.plannerBoard.create({ data: { title: `${PREFIX} board`, createdById: admin.id } });
  ids.board = board.id;
  const list = await prisma.plannerList.create({ data: { boardId: board.id, title: "List", position: 0 } });
  await prisma.plannerCard.create({
    data: { listId: list.id, title: "Planner card only", position: 0, createdById: admin.id },
  });
});

test.afterAll(async () => {
  const users = { email: { startsWith: PREFIX } };
  await prisma.plannerBoard.deleteMany({ where: { id: ids.board } });
  await prisma.project.deleteMany({ where: { id: ids.project } });
  await prisma.deskTicket.deleteMany({ where: { customerId: ids.customer } });
  await prisma.deskCustomer.deleteMany({ where: { id: ids.customer } });
  await prisma.session.deleteMany({ where: { user: users } });
  await prisma.user.deleteMany({ where: users });
  await prisma.$disconnect();
});

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || /hydrat/i.test(message.text())) errors.push(message.text());
  });
  return errors;
}

async function screenshot(page: Page, testInfo: TestInfo, name: string) {
  const directory = process.env.ULIXDESK_E2E_ARTIFACTS ?? testInfo.outputDir;
  await page.screenshot({ path: path.join(directory, name), fullPage: true });
}

const value = (page: Page, card: string) => page.getByTestId(card).getByTestId("kpi-value");

for (const theme of ["dark", "light"] as const) {
  test(`shows real Support Queue figures in ${theme} mode`, async ({ context, page }, testInfo) => {
    await signIn(context, prisma, emails[theme]);
    const errors = collectPageErrors(page);
    await page.goto("/dashboard");
    const group = page.getByRole("navigation", { name: "Primary" }).getByRole("group", { name: "ULIX SUPPORT" });
    await expect(group.getByRole("link")).toHaveText(["Queue", "Insights"]);
    await group.getByRole("link", { name: "Insights" }).click();

    await expect(page).toHaveURL(/\/desk\/reports$/);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(group.getByRole("link", { name: "Insights" })).toHaveAttribute("aria-current", "page");
    await expect(group.getByRole("link", { name: "Queue" })).not.toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { level: 1, name: "Support Reporting" })).toBeInViewport({ ratio: 1 });

    await page.getByRole("combobox", { name: "Assignee", exact: true }).selectOption(ids.agent);
    await expect(page).toHaveURL(new RegExp(`assignee=${ids.agent}`));
    await expect(value(page, "kpi-volume")).toHaveText("6");
    await expect(value(page, "kpi-first-response")).toHaveText("1h");
    await expect(page.getByTestId("kpi-first-response")).toContainText("Median · Target < 4h");
    await expect(value(page, "kpi-resolution")).toHaveText("15h");
    await expect(page.getByTestId("kpi-resolution")).toContainText("Target < 24h");
    await expect(value(page, "kpi-reopen")).toHaveText("0%");

    await expect(page.getByTestId("split-waiting")).toContainText("1");
    await expect(page.getByTestId("split-pending")).toContainText("350%");
    await expect(page.getByTestId("split-resolved")).toContainText("233.3%");
    await expect(page.getByTestId("risk-pill")).toHaveText("1 at SLA risk");
    await expect(page.getByTestId("age-1-3d")).toHaveAttribute("data-breach", "true");
    await expect(page.getByTestId("breach-callout")).toContainText(
      "25% of open tickets are older than 24 hours and over the 24h resolution SLA.",
    );
    await expect(page.getByTestId("total-opened")).toContainText("6");
    await expect(page.getByTestId("total-resolved")).toContainText("2");
    await expect(page.getByTestId("net-pill")).toContainText("Backlog growing · +4 net");

    const rows = page.getByTestId("pending-row");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Invoice PDF cuts off the last line");
    await expect(rows.nth(1)).toContainText("Contact form returns an error");
    await expect(rows.nth(2)).toContainText("Where do I change my billing email?");
    await expect(rows.nth(0).getByTestId("sla-badge")).toBeVisible();
    await expect(rows.nth(1).getByTestId("sla-badge")).toBeVisible();
    await expect(rows.nth(2).getByTestId("sla-badge")).toHaveCount(0);
    await expect(page.getByTestId("pending-table").getByRole("columnheader")).toHaveText([
      "Ticket",
      "Subject",
      "Age",
      "Status",
      "Assignee",
    ]);
    const main = page.locator("main");
    await expect(main).not.toContainText(/category|channel|board task only|planner card only/i);
    await screenshot(page, testInfo, `support-reports-${theme}.png`);

    const views = page.getByRole("navigation", { name: "Report views" });
    await views.getByRole("link", { name: "Open vs. Resolved" }).click();
    await expect(page).toHaveURL(/tab=open-vs-resolved/);
    await expect(page.getByTestId("flow-breakdown")).toBeVisible();
    await expect(page.getByTestId("flow-bucket")).toHaveCount(5);
    await expect(page.getByTestId("kpi-volume")).toHaveCount(0);
    await screenshot(page, testInfo, `support-reports-open-vs-resolved-${theme}.png`);
    await page.getByRole("combobox", { name: "Date range", exact: true }).selectOption("7d");
    await expect(page).toHaveURL(/tab=open-vs-resolved&range=7d/);
    await expect(page.getByTestId("flow-bucket")).toHaveCount(7);
    await views.getByRole("link", { name: "Overview" }).click();
    await expect(value(page, "kpi-volume")).toHaveText("6");

    const downloading = page.waitForEvent("download");
    await page.getByRole("link", { name: "Export" }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^support-report-7d-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = readFileSync(await download.path(), "utf8");
    expect(csv).toContain("Assignee,Report Agent");
    expect(csv).toContain("Invoice PDF cuts off the last line");
    expect(csv).toContain("'=2+2 formula subject");
    expect(csv).not.toContain("Board task only");
    expect(csv).not.toContain("Planner card only");

    await page.getByRole("combobox", { name: "Customer", exact: true }).selectOption("none");
    await expect(value(page, "kpi-volume")).toHaveText("0");
    await page.getByRole("combobox", { name: "Customer", exact: true }).selectOption(ids.customer);
    await expect(value(page, "kpi-volume")).toHaveText("6");

    await page.getByRole("combobox", { name: "Assignee", exact: true }).selectOption(ids.empty);
    await expect(value(page, "kpi-volume")).toHaveText("0");
    await expect(value(page, "kpi-first-response")).toHaveText("—");
    await expect(value(page, "kpi-resolution")).toHaveText("—");
    await expect(value(page, "kpi-reopen")).toHaveText("—");
    await expect(page.getByTestId("breach-callout")).toHaveText("No open tickets.");
    await expect(page.getByTestId("pending-table")).toContainText("Nothing is waiting on an agent.");
    await expect(page.getByTestId("trend-chart")).toContainText("No tickets were created in this range.");
    expect(await main.innerHTML()).not.toMatch(/NaN|Infinity|undefined/);
    await screenshot(page, testInfo, `support-reports-empty-${theme}.png`);

    await page.getByRole("combobox", { name: "Assignee", exact: true }).selectOption(ids.agent);
    await rows.nth(0).getByRole("link", { name: "Invoice PDF cuts off the last line" }).click();
    await expect(page).toHaveURL(/\/desk\/(?!reports)[a-z0-9]+$/);
    await expect(page.getByText("Invoice PDF cuts off the last line").first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("lets a manager in", async ({ context, page }) => {
  await signIn(context, prisma, emails.manager);
  const errors = collectPageErrors(page);
  await page.goto("/desk/reports");
  await expect(page.getByRole("heading", { level: 1, name: "Support Reporting" })).toBeVisible();
  expect((await context.request.get("/desk/reports/export")).status()).toBe(200);
  expect(errors).toEqual([]);
});

test("gives a member Queue only and refuses the report and export", async ({ context, page }) => {
  await signIn(context, prisma, emails.member);
  await page.goto("/desk");
  const group = page.getByRole("navigation", { name: "Primary" }).getByRole("group", { name: "ULIX SUPPORT" });
  await expect(group.getByRole("link")).toHaveText(["Queue"]);
  await expect(page.getByRole("heading", { name: "Support Queue", exact: true })).toBeVisible();

  const response = await page.goto("/desk/reports");
  expect(response?.status()).toBe(403);
  await expect(page.getByText("Support Reporting is for owners, admins, and managers.")).toBeVisible();
  await expect(page.getByTestId("kpi-volume")).toHaveCount(0);
  const exported = await context.request.get("/desk/reports/export");
  expect(exported.status()).toBe(403);
  expect(await exported.text()).not.toContain("Invoice PDF");
});

test("sends a signed-in portal customer to staff sign-in", async ({ context, page }) => {
  const token = createPortalToken();
  await prisma.deskCustomerSession.create({
    data: { customerId: ids.customer, tokenHash: hashPortalToken(token), expiresAt: new Date(Date.now() + DAY) },
  });
  await context.addCookies([{ name: PORTAL_SESSION_COOKIE, value: token, url: e2eOrigin }]);

  await page.goto("/desk/reports");
  await expect(page).toHaveURL(/\/login/);
  const exported = await context.request.get("/desk/reports/export", { maxRedirects: 0 });
  expect([303, 307]).toContain(exported.status());
  expect(exported.headers().location).toContain("/login");
});
