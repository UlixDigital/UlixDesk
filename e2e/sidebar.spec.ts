import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";

async function contentColumnWidth(page: Page) {
  return page.locator(".app-shell-grid > div").last().evaluate((el) => el.getBoundingClientRect().width);
}

test("desktop sidebar collapses flush, persists, and expands again", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign out" })).toBeInViewport();
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page.getByRole("button", { name: "Sign out" })).toBeInViewport();
    await page.setViewportSize({ width: 1280, height: 800 });

    const aside = page.locator("aside.app-sidebar");
    await expect(aside).toBeVisible();
    const expandedMain = await contentColumnWidth(page);
    const expandedAside = await aside.boundingBox();
    expect(expandedAside?.width ?? 0).toBeGreaterThan(200);

    await page.getByTestId("collapse-sidebar").click();
    await expect(page.locator("html")).toHaveAttribute("data-sidebar-collapsed", "true");
    await expect(aside).toBeHidden();
    await expect(page.getByTestId("expand-sidebar")).toBeVisible();
    const collapsedMain = await contentColumnWidth(page);
    expect(collapsedMain).toBeGreaterThan(expandedMain + 180);

    await page.goto("/planner");
    await expect(page.getByTestId("planner-workspace")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-sidebar-collapsed", "true");
    await expect(page.locator("aside.app-sidebar")).toBeHidden();
    const plannerMain = await contentColumnWidth(page);
    expect(plannerMain).toBeGreaterThan(1100);

    await page.reload();
    await expect(page.getByTestId("planner-workspace")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-sidebar-collapsed", "true");
    await expect(page.locator("aside.app-sidebar")).toBeHidden();

    await page.getByTestId("expand-sidebar").click();
    await expect(page.locator("html")).toHaveAttribute("data-sidebar-collapsed", "false");
    await expect(page.locator("aside.app-sidebar")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
    await expect(page.locator("aside.app-sidebar")).toBeVisible();
    const restored = await contentColumnWidth(page);
    expect(Math.abs(restored - expandedMain)).toBeLessThan(24);
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});

test("mobile menu still opens when the desktop sidebar preference is collapsed", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await signIn(context, prisma);
    await context.addCookies([
      {
        name: "ulixdesk_sidebar_collapsed",
        value: "1",
        url: "http://127.0.0.1:3100",
      },
    ]);
    const page = await context.newPage();
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
    const menu = page.getByRole("button", { name: "Menu" });
    await expect(menu).toBeVisible();
    await menu.click();
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Invoices" })).toBeVisible();
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});
