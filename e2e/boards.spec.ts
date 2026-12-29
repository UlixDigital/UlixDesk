import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "../src/lib/password";
import { signIn } from "./auth";

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

async function seedBoard(prisma: PrismaClient, suffix = "") {
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@ulix.test" } });
  const client = await prisma.client.create({ data: { name: `Northwind${suffix}` } });
  const project = await prisma.project.create({
    data: { name: `Board Website${suffix}`, billable: true, clientId: client.id },
  });
  const older = new Date("2026-12-20T08:00:00.000Z");
  const newer = new Date("2026-12-28T08:00:00.000Z");
  await prisma.todo.create({
    data: {
      projectId: project.id,
      title: "Active brief",
      description: "Draft the homepage brief",
      status: "open",
      boardStatus: "IN_PROGRESS",
      priority: "HIGH",
      createdById: owner.id,
      createdAt: older,
      updatedAt: newer,
      assignees: { create: { userId: owner.id } },
    },
  });
  await prisma.todo.create({
    data: {
      projectId: project.id,
      title: "Finished launch",
      status: "done",
      boardStatus: "COMPLETED",
      priority: "MEDIUM",
      createdById: owner.id,
      createdAt: newer,
      updatedAt: new Date("2026-12-29T08:00:00.000Z"),
      assignees: { create: { userId: owner.id } },
    },
  });
  await prisma.todo.create({
    data: {
      projectId: project.id,
      title: "Parked idea",
      status: "open",
      boardStatus: "OPEN",
      inBacklog: true,
      priority: "LOW",
      createdById: owner.id,
      assignees: { create: { userId: owner.id } },
    },
  });
  return { owner, project };
}

async function openBoards(page: Page, theme: "dark" | "light") {
  await page.goto("/dashboard");
  if (theme === "light") {
    await page.getByRole("button", { name: "Light theme" }).click();
  }
  await page.getByRole("navigation", { name: "Primary" }).locator('a[href="/boards"]').click();
  await expect(page.getByTestId("boards-directory")).toBeVisible();
}

test("project boards work in dark and light mode", async ({ browser }) => {
  test.setTimeout(180_000);
  const prisma = new PrismaClient();
  for (const theme of ["dark", "light"] as const) {
    const { project } = await seedBoard(prisma, ` ${theme}`);
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      timezoneId: "Asia/Colombo",
    });
    try {
      await prisma.user.updateMany({ where: { email: "owner@ulix.test" }, data: { themePreference: theme } });
      await signIn(context, prisma);
      const page = await context.newPage();
      const errors = collectPageErrors(page);
      await openBoards(page, theme);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
      await page.getByTestId(`board-project-${project.id}`).click();
      await expect(page.getByTestId("project-board-workspace")).toBeVisible();
      await expect(page.getByTestId("board-list-view")).toBeVisible();
      const rows = page.locator("[data-testid='board-list-view'] tbody tr");
      await expect(rows.first()).toContainText("Active brief");
      await expect(rows.last()).toContainText("Finished launch");
      await expect(page.locator("[data-board-status='IN_PROGRESS']").first()).toBeVisible();

      await page.getByRole("link", { name: "Board", exact: true }).click();
      await expect(page.getByTestId("board-kanban-view")).toBeVisible();
      await expect(page.getByTestId("kanban-column-IN_PROGRESS")).toContainText("Active brief");

      await page.getByRole("link", { name: /Backlog/ }).click();
      await expect(page.getByTestId("board-backlog-view")).toBeVisible();
      await page.getByRole("button", { name: "Move to Board" }).click();
      await expect(page.getByText("The backlog is empty.")).toBeVisible();

      await page.getByRole("link", { name: "List", exact: true }).click();
      await page.getByRole("button", { name: "+ Create task" }).click();
      const modal = page.getByTestId("board-task-modal");
      await modal.getByLabel("Title").fill("New QA pass");
      await modal.getByLabel("Status").selectOption("HUMAN_QA");
      await expect(modal.getByLabel("Due date")).toBeVisible();
      await modal.getByLabel("Due date").fill("2027-01-15");
      await modal.getByRole("button", { name: "Save task" }).click();
      await expect(page.getByRole("button", { name: "New QA pass" })).toBeVisible();
      await expect(page.locator("tr", { hasText: "New QA pass" })).toContainText("Due date");
      await expect(page.locator("tr", { hasText: "New QA pass" })).toContainText("Jan 15, 2027");
      const saved = await prisma.todo.findFirstOrThrow({ where: { projectId: project.id, title: "New QA pass" } });
      expect(saved.dueDate?.toISOString().slice(0, 10)).toBe("2027-01-15");
      await page.locator("tr", { hasText: "New QA pass" }).getByLabel("Status").selectOption("COMPLETED");
      // Completed rows sit at the bottom, newest first, so it lands just above the older one.
      await expect(rows.nth(-2)).toContainText("New QA pass");
      await expect(rows.last()).toContainText("Finished launch");
      expect(errors, errors.join("\n")).toEqual([]);
    } finally {
      await context.close();
    }
  }
  await prisma.$disconnect();
});

test("creates a project task from a Planner card and shows it on the board", async ({ browser }) => {
  test.setTimeout(180_000);
  const prisma = new PrismaClient();
  const passwordHash = await hashPassword("unused-password");
  const member = await prisma.user.create({
    data: { email: "planner-task@ulix.test", name: "Pia Planner", role: "member", passwordHash },
  });
  const project = await prisma.project.create({ data: { name: "Planner Linked", billable: true } });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    timezoneId: "Asia/Colombo",
  });
  try {
    await signIn(context, prisma, member.email);
    const page = await context.newPage();
    const errors = collectPageErrors(page);
    await page.goto("/planner");
    await page.getByRole("button", { name: "Switch boards" }).click();
    const boards = page.getByTestId("switch-boards-modal");
    await boards.getByRole("button", { name: "+ New board" }).click();
    await boards.getByLabel("Board title").fill("Task source");
    await boards.getByRole("button", { name: "Create board" }).click();
    await expect(page.getByRole("heading", { name: "Task source" })).toBeVisible();
    await page.getByRole("button", { name: "+ Add another list" }).click();
    await page.getByLabel("List title").fill("Inbox work");
    await page.getByRole("button", { name: "Add list" }).click();
    const list = page.locator("[data-list-title='Inbox work']");
    await list.getByRole("button", { name: "+ Add a card" }).click();
    await list.getByLabel("Title").fill("Write launch notes");
    await list.getByRole("button", { name: "Add a card" }).click();
    await list.locator("article").filter({ hasText: "Write launch notes" }).click();
    await expect(page.getByTestId("card-detail-modal")).toBeVisible();
    await page.getByRole("button", { name: "Create project task" }).click();
    const form = page.getByTestId("create-project-task-form");
    await expect(form).toBeVisible();
    await expect(form.getByLabel("Title")).toHaveValue("Write launch notes");
    await form.getByLabel("Project").selectOption(project.id);
    await form.getByLabel("Pia Planner").check();
    await form.getByRole("button", { name: "Create task" }).click();
    await expect(page.getByTestId("create-project-task-success")).toBeVisible();
    await page.getByRole("link", { name: "Open project board" }).click();
    await expect(page.getByTestId("board-list-view")).toBeVisible();
    await expect(page.getByRole("button", { name: "Write launch notes" })).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});
