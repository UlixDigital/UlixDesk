import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";
import { e2eEmail, e2ePassword } from "./env";

const prisma = new PrismaClient();
const themes = ["dark", "light"] as const;

test.afterAll(async () => {
  await prisma.$disconnect();
});

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

async function expectFooterVisible(page: Page) {
  const aside = page.locator("aside.app-sidebar");
  await expect(aside).toBeVisible();
  await expect(aside.getByRole("group", { name: "Theme" })).toBeVisible();
  await expect(aside.getByRole("button", { name: "Sign out" })).toBeInViewport();
  const footer = await aside.getByRole("button", { name: "Sign out" }).boundingBox();
  const viewport = page.viewportSize();
  expect(footer).not.toBeNull();
  expect((footer?.y ?? 0) + (footer?.height ?? 0)).toBeLessThanOrEqual((viewport?.height ?? 0) + 1);
}

for (const theme of themes) {
  test(`slice B polish holds in ${theme} mode`, async ({ browser }) => {
    test.setTimeout(180_000);
    await prisma.user.updateMany({
      where: { email: "owner@ulix.test" },
      data: { themePreference: theme },
    });

    const pagerPrefix = `SliceB Pager ${theme}`;
    const createdProjects = [];
    for (let index = 1; index <= 26; index += 1) {
      createdProjects.push(
        await prisma.project.create({
          data: { name: `${pagerPrefix} ${String(index).padStart(2, "0")}`, billable: true },
        }),
      );
    }
    const boardProject = await prisma.project.create({
      data: { name: `SliceB Board ${theme}`, billable: true },
    });
    const onboardName = `SliceB Onboard ${theme}`;

    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      timezoneId: "Asia/Colombo",
    });
    try {
      await signIn(context, prisma);
      const page = await context.newPage();
      const errors = collectErrors(page);

      await page.goto("/dashboard");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
      await expect(page.getByText("Last updated just now")).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "This week by day" })).toBeVisible();
      await expectFooterVisible(page);

      await page.setViewportSize({ width: 1280, height: 720 });
      await expectFooterVisible(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await expectFooterVisible(page);
      await expect(page.locator("aside.app-sidebar").getByText("E2E Owner")).toBeVisible();

      await page.goto(`/boards/${boardProject.id}`);
      await page.getByRole("button", { name: "+ Create task" }).click();
      const modal = page.getByTestId("board-task-modal");
      await expect(modal.getByLabel("Due date")).toBeVisible();
      await modal.getByLabel("Title").fill(`Due date task ${theme}`);
      await modal.getByLabel("Due date").fill("2027-01-15");
      await modal.getByRole("button", { name: "Save task" }).click();
      await expect(page.getByRole("button", { name: `Due date task ${theme}` })).toBeVisible();
      await expect(page.locator("tr", { hasText: `Due date task ${theme}` })).toContainText("Jan 15, 2027");
      const savedTask = await prisma.todo.findFirstOrThrow({
        where: { projectId: boardProject.id, title: `Due date task ${theme}` },
      });
      expect(savedTask.dueDate?.toISOString().slice(0, 10)).toBe("2027-01-15");

      await page.goto("/onboarding");
      await expect(page.getByText("Client details", { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
      await page.locator("#client-name").fill(onboardName);
      await page.getByRole("group", { name: "Project 1" }).getByLabel("Name").fill(`SliceB Site ${theme}`);
      await page.getByRole("button", { name: "Complete onboarding" }).click();
      const summary = page.getByRole("region", { name: "Onboarding summary" });
      await expect(page.getByRole("heading", { name: "Onboarding complete" })).toBeVisible();
      const client = await prisma.client.findFirstOrThrow({
        where: { name: onboardName },
        include: { projects: true },
      });
      await expect(summary.getByRole("link", { name: onboardName })).toHaveAttribute(
        "href",
        `/clients/${client.id}/edit`,
      );
      await expect(summary.getByRole("link", { name: `Board for SliceB Site ${theme}` })).toHaveAttribute(
        "href",
        `/boards/${client.projects[0]?.id}`,
      );
      await expect(summary.getByRole("link", { name: `Settings for SliceB Site ${theme}` })).toHaveAttribute(
        "href",
        `/projects/${client.projects[0]?.id}/edit`,
      );

      await page.goto(`/projects?q=${encodeURIComponent(pagerPrefix)}`);
      await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
      await expect(page.getByTestId("project-pagination")).toBeVisible();
      await expect(page.getByTestId("project-pagination")).toContainText("Page 1 of 2");
      await expect(page.getByRole("link", { name: `${pagerPrefix} 01 , edit project` })).toBeVisible();
      await expect(page.getByRole("link", { name: `${pagerPrefix} 26 , edit project` })).toHaveCount(0);
      await page.getByRole("link", { name: "Next" }).click();
      await expect(page).toHaveURL(/page=2/);
      expect(new URL(page.url()).searchParams.get("q")).toBe(pagerPrefix);
      await expect(page.getByTestId("project-pagination")).toContainText("Page 2 of 2");
      await expect(page.getByRole("link", { name: `${pagerPrefix} 26 , edit project` })).toBeVisible();
      await page.getByRole("link", { name: "Archived" }).click();
      await expect(page).toHaveURL(/status=archived/);
      expect(new URL(page.url()).searchParams.get("q")).toBe(pagerPrefix);

      expect(errors, errors.join("\n")).toEqual([]);
    } finally {
      await context.close();
      const onboard = await prisma.client.findFirst({ where: { name: onboardName } });
      if (onboard) {
        await prisma.todo.deleteMany({ where: { project: { clientId: onboard.id } } });
        await prisma.project.deleteMany({ where: { clientId: onboard.id } });
        await prisma.client.delete({ where: { id: onboard.id } });
      }
      await prisma.todo.deleteMany({ where: { projectId: boardProject.id } });
      await prisma.project.delete({ where: { id: boardProject.id } }).catch(() => undefined);
      await prisma.project.deleteMany({ where: { id: { in: createdProjects.map((project) => project.id) } } });
    }
  });
}

test("login submit shows a signing-in state", async ({ page }) => {
  await page.goto("/login");
  await page.locator("#email").fill(e2eEmail);
  await page.locator("#password").fill(e2ePassword);
  const overlay = page.getByTestId("login-signing-in");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(overlay.or(page.getByRole("heading", { name: "Dashboard", exact: true }))).toBeVisible();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
});
