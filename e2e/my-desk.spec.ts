import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

async function seedDesk(prisma: PrismaClient, theme: "dark" | "light") {
  const user = (email: string, name: string, role: "admin" | "member") =>
    prisma.user.create({ data: { email, name, role, passwordHash: "unused", themePreference: theme } });
  const me = await user(`my-desk-${theme}@ulix.test`, `Dana ${theme}`, "admin");
  const teammate = await user(`my-desk-other-${theme}@ulix.test`, `Robin ${theme}`, "member");
  const project = async (name: string) => {
    const client = await prisma.client.create({ data: { name: `${name} client` } });
    return prisma.project.create({ data: { name, billable: true, clientId: client.id } });
  };
  const website = await project(`Desk Website ${theme}`);
  const mobile = await project(`Desk Mobile ${theme}`);
  const task = (projectId: string, title: string, boardStatus: string, assigneeId = me.id, priority = "MEDIUM") =>
    prisma.todo.create({
      data: {
        projectId,
        title,
        boardStatus,
        priority,
        status: boardStatus === "COMPLETED" || boardStatus === "CANCELLED" ? "done" : "open",
        createdById: me.id,
        assignees: { create: { userId: assigneeId } },
      },
    });
  const brief = await task(website.id, `Homepage brief ${theme}`, "IN_PROGRESS", me.id, "HIGH");
  const release = await task(mobile.id, `Release checklist ${theme}`, "OPEN", me.id, "URGENT");
  await task(website.id, `Shipped banner ${theme}`, "COMPLETED");
  await task(mobile.id, `Dropped spike ${theme}`, "CANCELLED");
  await task(website.id, `Teammate only ${theme}`, "OPEN", teammate.id);
  const ticket = (summary: string, status: "HUMAN_QA" | "COMPLETED" | "OPEN", assigneeId: string) =>
    prisma.deskTicket.create({
      data: { summary, status, assigneeId, urgency: "HIGH", reporterEmail: "reporter@ulix.test" },
    });
  const checkout = await ticket(`Checkout error ${theme}`, "HUMAN_QA", me.id);
  await ticket(`Closed ticket ${theme}`, "COMPLETED", me.id);
  await ticket(`Teammate ticket ${theme}`, "OPEN", teammate.id);
  return { me, website, mobile, brief, release, checkout };
}

test("personal Desk and Support Queue work in dark and light mode", async ({ browser }) => {
  test.setTimeout(180_000);
  const prisma = new PrismaClient();
  try {
    for (const theme of ["dark", "light"] as const) {
      const { me, website, brief, release, checkout } = await seedDesk(prisma, theme);
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        timezoneId: "Asia/Colombo",
      });
      try {
        await signIn(context, prisma, me.email);
        const page = await context.newPage();
        const errors = collectPageErrors(page);
        const nav = page.getByRole("navigation", { name: "Primary" });
        const list = page.getByTestId("my-desk-list");
        const rows = list.locator("tbody tr");

        await page.goto("/dashboard");
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        const labels = (await nav.locator("a").allTextContents()).map((label) => label.trim());
        expect(labels.slice(0, 6)).toEqual(["Overview", "My Desk", "Projects", "Planner", "Timesheets", "Queue"]);
        await expect(nav.getByRole("group", { name: "DESK" })).toBeVisible();
        await expect(nav.getByRole("group", { name: "ULIX SUPPORT" })).toBeVisible();
        await expect(nav.getByRole("link", { name: "My Desk", exact: true })).toHaveAttribute("href", "/my-desk");
        await expect(nav.getByRole("link", { name: "Queue", exact: true })).toHaveAttribute("href", "/desk");

        await nav.getByRole("link", { name: "My Desk", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Desk", exact: true })).toBeVisible();
        await expect(rows).toHaveCount(3);
        for (const title of [brief.title, release.title, checkout.summary]) {
          await expect(list.getByRole("link", { name: title })).toBeVisible();
        }
        for (const title of ["Shipped banner", "Dropped spike", "Teammate only", "Closed ticket", "Teammate ticket"]) {
          await expect(list).not.toContainText(`${title} ${theme}`);
        }
        await expect(list).toContainText(`DESK-${checkout.ticketNumber} · Support Queue`);

        const sources = page.getByRole("group", { name: "Source" });
        await sources.getByRole("button", { name: /^Project tasks/ }).click();
        await expect(rows).toHaveCount(2);
        await page.getByTestId("my-desk").getByRole("combobox", { name: "Project", exact: true }).selectOption(website.id);
        await expect(rows).toHaveCount(1);
        await sources.getByRole("button", { name: /^Support Queue/ }).click();
        await expect(rows).toHaveCount(1);
        await expect(rows).toContainText(checkout.summary);
        await sources.getByRole("button", { name: /^All/ }).click();
        await expect(rows).toHaveCount(1);
        await page.getByTestId("my-desk").getByRole("combobox", { name: "Project", exact: true }).selectOption("");
        await expect(rows).toHaveCount(3);
        const statusFilter = page.getByTestId("my-desk").getByRole("combobox", { name: "Status", exact: true });
        await expect(statusFilter.locator("option", { hasText: /Completed|Cancelled/ })).toHaveCount(0);
        await page.getByRole("searchbox", { name: "Search your Desk" }).fill("release");
        await expect(rows).toHaveCount(1);
        await page.getByRole("searchbox", { name: "Search your Desk" }).fill("");

        const briefStatus = page.getByRole("combobox", { name: `Status for ${brief.title}` });
        await briefStatus.selectOption("AI_REVIEW");
        await expect
          .poll(async () => (await prisma.todo.findUniqueOrThrow({ where: { id: brief.id } })).boardStatus)
          .toBe("AI_REVIEW");
        await page.reload();
        await expect(briefStatus).toHaveValue("AI_REVIEW");

        await page.getByRole("combobox", { name: `Status for ${release.title}` }).selectOption("COMPLETED");
        await expect(list).not.toContainText(release.title);
        await page.getByRole("combobox", { name: `Status for ${checkout.summary}` }).selectOption("COMPLETED");
        await expect(list).not.toContainText(checkout.summary);
        await expect
          .poll(async () => (await prisma.todo.findUniqueOrThrow({ where: { id: release.id } })).status)
          .toBe("done");
        await expect
          .poll(async () => (await prisma.deskTicket.findUniqueOrThrow({ where: { id: checkout.id } })).status)
          .toBe("COMPLETED");
        await page.reload();
        await expect(rows).toHaveCount(1);
        await expect(rows).toContainText(brief.title);

        await rows.getByRole("link", { name: "Board", exact: true }).click();
        await expect(page).toHaveURL(`/boards/${website.id}`);
        await expect(page.getByTestId(`board-task-${brief.id}`)).toBeVisible();
        await page.goto(`/boards/${release.projectId}`);
        await expect(page.getByTestId(`board-task-${release.id}`).getByRole("combobox")).toHaveValue("COMPLETED");

        await nav.getByRole("link", { name: "Queue", exact: true }).click();
        await expect(page.getByRole("heading", { name: "Support Queue", exact: true })).toBeVisible();
        await expect(page.locator("tr", { hasText: checkout.summary })).toContainText("Completed");
        await page.getByRole("link", { name: checkout.summary }).click();
        await expect(page).toHaveURL(`/desk/${checkout.id}`);
        await expect(page.getByRole("main").getByRole("link", { name: "Support Queue" })).toBeVisible();
        await page.goto("/desk/new");
        await expect(page.getByRole("heading", { name: "New ticket" })).toBeVisible();

        await prisma.deskTicket.update({ where: { id: checkout.id }, data: { status: "HUMAN_QA" } });
        await page.goto("/my-desk");
        await rows.filter({ hasText: checkout.summary }).getByRole("link", { name: "Ticket", exact: true }).click();
        await expect(page).toHaveURL(`/desk/${checkout.id}`);
        await expect(page.getByRole("heading", { name: checkout.summary })).toBeVisible();

        await page.goto("/portal/login");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("body")).not.toContainText("Support Queue");
        expect(errors, errors.join("\n")).toEqual([]);
      } finally {
        await context.close();
      }
    }
  } finally {
    await prisma.$disconnect();
  }
});
