import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";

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

async function fillRichDescription(page: Page, editor: ReturnType<Page["getByRole"]>) {
  await editor.click();
  await page.getByRole("button", { name: "Bold" }).click();
  await page.keyboard.type("Ship the brief");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Bullets" }).click();
  await page.keyboard.type("Draft copy");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Review links");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Open brief");
  await page.keyboard.down("Shift");
  for (let i = 0; i < "Open brief".length; i += 1) await page.keyboard.press("ArrowLeft");
  await page.keyboard.up("Shift");
  page.once("dialog", (dialog) => dialog.accept("https://example.com/brief"));
  await page.getByRole("button", { name: "Link" }).click();
}

for (const theme of themes) {
  test(`creates a rich-text board task in ${theme} mode`, async ({ browser }) => {
    test.setTimeout(180_000);
    await prisma.user.updateMany({
      where: { email: "owner@ulix.test" },
      data: { themePreference: theme },
    });
    const project = await prisma.project.create({
      data: { name: `Rich Text Board ${theme}`, billable: true },
    });
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      timezoneId: "Asia/Colombo",
    });
    try {
      await signIn(context, prisma);
      const page = await context.newPage();
      const errors = collectErrors(page);
      await page.goto(`/boards/${project.id}`);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await page.getByRole("button", { name: "+ Create task" }).click();
      const modal = page.getByTestId("board-task-modal");
      await expect(modal.getByRole("textbox", { name: "Description" })).toBeVisible();
      await expect(modal.getByRole("button", { name: "Bold" })).toBeVisible();
      await modal.getByLabel("Title").fill(`Formatted brief ${theme}`);
      await fillRichDescription(page, modal.getByRole("textbox", { name: "Description" }));
      await modal.getByLabel("Due date").fill("2027-01-15");
      await modal.getByRole("button", { name: "Save task" }).click();
      await expect(page.getByRole("button", { name: `Formatted brief ${theme}` })).toBeVisible();
      await expect(page.locator("tr", { hasText: `Formatted brief ${theme}` })).toContainText("Jan 15, 2027");

      const saved = await prisma.todo.findFirstOrThrow({
        where: { projectId: project.id, title: `Formatted brief ${theme}` },
      });
      expect(saved.dueDate?.toISOString().slice(0, 10)).toBe("2027-01-15");
      expect(saved.detailsHtml).toContain("Ship the brief");
      expect(saved.detailsHtml).toMatch(/<(strong|b)>/);
      expect(saved.detailsHtml).toContain("<li>");
      expect(saved.detailsHtml).toContain('href="https://example.com/brief"');
      expect(saved.description).toContain("Ship the brief");
      expect(saved.description).toContain("Draft copy");
      expect(saved.description).not.toContain("<strong>");

      await page.getByRole("button", { name: `Formatted brief ${theme}` }).click();
      const detail = page.getByTestId("task-detail");
      await expect(detail).toBeVisible();
      await expect(detail.locator("strong, b").filter({ hasText: "Ship the brief" })).toBeVisible();
      await expect(detail.locator("ul li").filter({ hasText: "Draft copy" })).toBeVisible();
      await expect(detail.locator("ul li").filter({ hasText: "Review links" })).toBeVisible();
      await expect(detail.getByRole("link", { name: "Open brief" })).toHaveAttribute(
        "href",
        "https://example.com/brief",
      );
      expect(errors, errors.join("\n")).toEqual([]);
    } finally {
      await context.close();
      await prisma.todo.deleteMany({ where: { projectId: project.id } });
      await prisma.project.delete({ where: { id: project.id } }).catch(() => undefined);
    }
  });
}
