import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";

/** 1×1 PNG, so the preview has a real image to decode. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

async function seed(prisma: PrismaClient, theme: "dark" | "light") {
  await prisma.workspaceSettings.upsert({
    where: { id: "workspace" },
    update: { timeZone: "Asia/Colombo" },
    create: { id: "workspace", timeZone: "Asia/Colombo" },
  });
  const owner = await prisma.user.update({ where: { email: "owner@ulix.test" }, data: { themePreference: theme } });
  const teammate = await prisma.user.create({
    data: { email: `task-mate-${theme}@ulix.test`, name: `Mira ${theme}`, role: "member", passwordHash: "unused" },
  });
  const client = await prisma.client.create({ data: { name: `Lakeside ${theme}` } });
  const project = await prisma.project.create({
    data: { name: `Detail Project ${theme}`, billable: true, clientId: client.id },
  });
  const task = (title: string, extra: { inBacklog?: boolean } = {}) =>
    prisma.todo.create({
      data: {
        projectId: project.id,
        title,
        createdById: owner.id,
        createdAt: new Date("2026-12-28T20:00:00.000Z"),
        assignees: { create: { userId: owner.id } },
        ...extra,
      },
    });
  const main = await task(`Onboarding flow ${theme}`);
  await task(`Parked research ${theme}`, { inBacklog: true });
  return { owner, teammate, project, main };
}

test("Support Queue style task detail works in dark and light mode", async ({ browser }) => {
  test.setTimeout(240_000);
  const prisma = new PrismaClient();
  try {
    for (const theme of ["dark", "light"] as const) {
      const { owner, teammate, project, main } = await seed(prisma, theme);
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        timezoneId: "Asia/Colombo",
      });
      try {
        await signIn(context, prisma);
        const page = await context.newPage();
        const errors = collectPageErrors(page);
        const dialog = page.getByTestId("task-detail");
        const sidebar = page.getByTestId("task-detail-sidebar");
        const badges = page.getByTestId("task-header-badges");
        const status = sidebar.getByLabel("Status", { exact: true });
        const nextStep = dialog.getByRole("group", { name: "Next step" });
        const otherActions = dialog.getByRole("group", { name: "Other actions" });
        const stored = () =>
          prisma.todo.findUniqueOrThrow({ where: { id: main.id }, include: { assignees: true } });

        await page.goto(`/boards/${project.id}`);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await page.getByRole("button", { name: `Onboarding flow ${theme}` }).click();
        await expect(dialog).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/boards/${project.id}\\?task=${main.id}$`));
        await expect(dialog.getByRole("heading", { level: 1, name: `Onboarding flow ${theme}` })).toBeVisible();
        await expect(page.getByTestId("task-key")).toHaveText(`TASK-${main.id.slice(-6).toUpperCase()}`);
        await expect(page.getByTestId("task-created")).toHaveText("29 Dec 2026, 01:30:00");
        await expect(sidebar).toContainText("Project task");
        await expect(sidebar).toContainText(`Client: Lakeside ${theme}`);

        await nextStep.getByRole("button", { name: "In Progress" }).click();
        await expect(status).toHaveValue("IN_PROGRESS");
        await expect(badges).toContainText("In Progress");
        await otherActions.getByRole("button", { name: "Waiting for Customer" }).click();
        await expect(status).toHaveValue("WAITING_FOR_CUSTOMER");
        await nextStep.getByRole("button", { name: "In Progress" }).click();
        await expect(status).toHaveValue("IN_PROGRESS");
        await nextStep.getByRole("button", { name: "AI Review" }).click();
        await nextStep.getByRole("button", { name: "Human QA" }).click();
        await nextStep.getByRole("button", { name: "Completed" }).click();
        await expect(status).toHaveValue("COMPLETED");
        await expect.poll(async () => (await stored()).status).toBe("done");
        await nextStep.getByRole("button", { name: "Reopen" }).click();
        await expect.poll(async () => (await stored()).status).toBe("open");
        await status.selectOption("CHANGES_REQUIRED");
        await expect(badges).toContainText("Changes Required");

        await dialog.getByRole("button", { name: "Edit title" }).click();
        await dialog.getByLabel("Title", { exact: true }).fill(`Onboarding checklist ${theme}`);
        await dialog.getByLabel("Title", { exact: true }).press("Enter");
        await expect(
          dialog.getByRole("heading", { level: 1, name: `Onboarding checklist ${theme}` }),
        ).toBeVisible();

        await dialog.getByRole("button", { name: "Edit description" }).click();
        await dialog.getByRole("textbox", { name: "Description" }).fill("Walk new clients through the first week.");
        await dialog.getByRole("button", { name: "Save", exact: true }).click();
        await expect(dialog.getByRole("button", { name: "Edit description" })).toBeVisible();
        await expect(dialog.getByText("Walk new clients through the first week.")).toBeVisible();

        await dialog.getByRole("button", { name: "Add website URL" }).click();
        await dialog.getByRole("textbox", { name: "Website URL" }).fill("https://example.com/onboarding");
        await dialog.getByRole("button", { name: "Save", exact: true }).click();
        await expect(dialog.getByRole("link", { name: "https://example.com/onboarding" })).toBeVisible();

        await sidebar.getByLabel("Due date").fill("2027-01-15");
        await expect.poll(async () => (await stored()).dueDate?.toISOString().slice(0, 10)).toBe("2027-01-15");
        await sidebar.getByLabel("Priority").selectOption("URGENT");
        await expect(badges).toContainText("Urgent");
        await sidebar.getByLabel(teammate.name).check();
        await expect.poll(async () => (await stored()).assignees.length).toBe(2);
        await sidebar.getByLabel("Reporter", { exact: true }).selectOption(`user:${teammate.id}`);
        await expect(page.getByTestId("task-reporter")).toContainText(teammate.email);
        await sidebar.getByLabel("Keep this task in the project Backlog").check();
        await expect.poll(async () => (await stored()).inBacklog).toBe(true);
        await sidebar.getByLabel("Keep this task in the project Backlog").uncheck();
        await expect.poll(async () => (await stored()).inBacklog).toBe(false);
        await expect(status).toHaveValue("OPEN");

        await expect(dialog.getByRole("tab", { name: "Internal Notes" })).toHaveAttribute("aria-selected", "true");
        await dialog.getByLabel("Internal note", { exact: true }).fill("Check the invite copy first.");
        await dialog.getByRole("button", { name: "Add internal note" }).click();
        await expect(dialog.getByText("Check the invite copy first.")).toBeVisible();
        await dialog.getByRole("tab", { name: "Customer Comments" }).click();
        await expect(dialog.getByText("nothing is emailed")).toBeVisible();
        await dialog.getByLabel("Customer comment", { exact: true }).fill("Your walkthrough is on the way.");
        await dialog.getByRole("button", { name: "Add customer comment" }).click();
        await expect(dialog.getByText("Your walkthrough is on the way.")).toBeVisible();
        await dialog.getByRole("button", { name: "Customer Comments", exact: true }).click();
        await expect(dialog.getByText("Check the invite copy first.")).toHaveCount(0);
        await dialog.getByRole("button", { name: "All", exact: true }).click();
        await expect(dialog.getByText("Check the invite copy first.")).toBeVisible();

        await dialog.getByLabel("Attachment", { exact: true }).setInputFiles([
          { name: "mockup.png", mimeType: "image/png", buffer: PNG },
          { name: "brief.txt", mimeType: "text/plain", buffer: Buffer.from("Onboarding brief") },
        ]);
        await dialog.getByRole("button", { name: "Add attachments" }).click();
        const preview = dialog.getByRole("img", { name: "mockup.png" });
        await expect(preview).toBeVisible();
        await expect
          .poll(() => preview.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth))
          .toBe(1);
        const [download] = await Promise.all([
          page.waitForEvent("download"),
          dialog.getByRole("link", { name: "brief.txt" }).click(),
        ]);
        expect(download.suggestedFilename()).toBe("brief.txt");
        page.once("dialog", (prompt) => void prompt.accept());
        await dialog.getByRole("button", { name: "Delete brief.txt" }).click();
        await expect(dialog.getByRole("link", { name: "brief.txt" })).toHaveCount(0);
        await expect(preview).toBeVisible();

        await expect(await stored()).toMatchObject({ boardStatus: "OPEN", status: "open", priority: "URGENT" });
        await dialog.getByRole("button", { name: "Close" }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL(new RegExp(`/boards/${project.id}$`));
        await expect(page.getByRole("button", { name: `Onboarding checklist ${theme}` })).toBeVisible();

        await page.getByRole("link", { name: "Board", exact: true }).click();
        await page.getByRole("button", { name: `Onboarding checklist ${theme}` }).click();
        await expect(dialog).toBeVisible();
        await expect(page).toHaveURL(/view=board/);
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(page.getByTestId("board-kanban-view")).toBeVisible();

        await page.getByRole("link", { name: /Backlog/ }).click();
        await page.getByRole("button", { name: `Parked research ${theme}` }).click();
        await expect(dialog).toBeVisible();
        await expect(sidebar.getByLabel("Keep this task in the project Backlog")).toBeChecked();
        await dialog.getByRole("button", { name: "Close" }).click();
        await expect(page.getByTestId("board-backlog-view")).toBeVisible();

        await page.goto("/my-desk");
        await page.getByRole("link", { name: `Onboarding checklist ${theme}` }).click();
        await expect(dialog).toBeVisible();
        await expect(page).toHaveURL(new RegExp(`/boards/${project.id}\\?task=${main.id}$`));
        await expect(sidebar).toContainText(owner.name);
        await expect(dialog.getByText("Your walkthrough is on the way.")).toBeVisible();
        await dialog.getByRole("button", { name: "Close" }).click();
        await expect(dialog).toHaveCount(0);
        await expect(page).toHaveURL(/\/my-desk$/);

        await page.goto(`/boards/${project.id}?task=missing`);
        await expect(dialog).toContainText("That task no longer exists.");
        await dialog.getByRole("button", { name: "Close" }).click();
        await expect(page).toHaveURL(new RegExp(`/boards/${project.id}$`));

        expect(errors, errors.join("\n")).toEqual([]);
      } finally {
        await context.close();
      }
    }
  } finally {
    await prisma.$disconnect();
  }
});
