import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { signIn } from "./auth";
import { e2eEmail } from "./env";

test("a few-second entry stays intact through the edit form", async ({ browser }) => {
  test.setTimeout(180_000);
  const prisma = new PrismaClient();
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: e2eEmail } });
  // Specs share one database and some of them change the workspace timezone.
  const settings = await prisma.workspaceSettings.findUnique({ where: { id: "workspace" } });
  await prisma.workspaceSettings.upsert({
    where: { id: "workspace" },
    create: { id: "workspace", timeZone: "Asia/Colombo" },
    update: { timeZone: "Asia/Colombo" },
  });
  const project = await prisma.project.create({ data: { name: "Short Entry Project", billable: true } });
  const todo = await prisma.todo.create({
    data: { projectId: project.id, title: "Build the hero", createdById: owner.id, status: "done" },
  });
  // 20:06:12 to 20:06:17 in Asia/Colombo, with the milliseconds a timer stores.
  const startedAt = new Date("2026-10-08T14:36:12.417Z");
  const endedAt = new Date("2026-10-08T14:36:17.717Z");
  const entry = await prisma.timeEntry.create({
    data: {
      projectId: project.id,
      todoId: todo.id,
      userId: owner.id,
      startedAt,
      endedAt,
      billable: true,
      source: "timer",
    },
  });
  try {
    for (const theme of ["dark", "light"] as const) {
      await prisma.user.update({ where: { id: owner.id }, data: { themePreference: theme } });
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        timezoneId: "Asia/Colombo",
      });
      try {
        await signIn(context, prisma);
        const page = await context.newPage();
        const errors: string[] = [];
        page.on("pageerror", (error) => errors.push(error.message));
        page.on("console", (message) => {
          if (message.type() === "error") errors.push(message.text());
        });

        await page.goto(`/timesheets/${entry.id}/edit`);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expect(page.locator("#entry-start")).toHaveValue("20:06:12");
        await expect(page.locator("#entry-end")).toHaveValue("20:06:17");
        await expect(page.getByRole("option", { name: "Build the hero (Done)" })).toBeVisible();
        await expect(page.getByText("5s", { exact: true })).toBeVisible();

        const note = `Saved in ${theme} mode`;
        await page.locator("#entry-note").fill(note);
        await page.getByRole("button", { name: "Save changes" }).click();
        await page.waitForURL(/\/timesheets\?date=2026-10-08/);
        const row = page.getByRole("listitem").filter({ hasText: note });
        await expect(row.getByText("5s · ")).toBeVisible();

        const saved = await prisma.timeEntry.findUniqueOrThrow({ where: { id: entry.id } });
        expect(saved.startedAt).toEqual(startedAt);
        expect(saved.endedAt).toEqual(endedAt);
        expect(errors).toEqual([]);
      } finally {
        await context.close();
      }
    }
  } finally {
    await prisma.timeEntry.deleteMany({ where: { projectId: project.id } });
    await prisma.project.delete({ where: { id: project.id } });
    await prisma.user.update({ where: { id: owner.id }, data: { themePreference: "dark" } });
    if (settings) {
      await prisma.workspaceSettings.update({ where: { id: "workspace" }, data: { timeZone: settings.timeZone } });
    }
    await prisma.$disconnect();
  }
});
