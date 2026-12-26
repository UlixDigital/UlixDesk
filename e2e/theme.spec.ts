import { mkdir } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "../src/lib/password";
import { e2eEmail, e2ePassword } from "./env";
import "./env";

async function backgroundRgb(page: Page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

function isDarkRgb(color: string) {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return false;
  const [r, g, b] = match.slice(1).map(Number);
  return r < 20 && g < 22 && b < 24;
}

function isDarkText(color: string) {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return false;
  const [r, g, b] = match.slice(1).map(Number);
  return r < 80 && g < 90 && b < 110;
}

function isLightRgb(color: string) {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return false;
  const [r, g, b] = match.slice(1).map(Number);
  return r > 220 && g > 220 && b > 220;
}

async function capture(page: Page, name: string) {
  const dir = process.env.ULIXDESK_E2E_ARTIFACTS;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name), fullPage: true });
}

async function signIn(page: Page) {
  await page.goto("/login");
  await page.locator("#email").fill(e2eEmail);
  await page.locator("#password").fill(e2ePassword);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
}

test("login and dashboard start in dark mode", async ({ page }) => {
  const prisma = new PrismaClient();
  await prisma.user.updateMany({ where: { email: e2eEmail }, data: { themePreference: "dark" } });
  await prisma.$disconnect();
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);
  await capture(page, "login-dark.png");

  await signIn(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);
  await expect(page.getByRole("group", { name: "Theme" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dark theme" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Light theme" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dark", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Light", exact: true })).toHaveCount(0);
  const timerSelect = page.locator("#timer-project");
  if (await timerSelect.count()) {
    const pad = await timerSelect.evaluate((el) => getComputedStyle(el).paddingRight);
    expect(Number.parseFloat(pad)).toBeGreaterThanOrEqual(36);
    expect(await timerSelect.evaluate((el) => getComputedStyle(el).appearance)).toBe("none");
  }
  await capture(page, "dashboard-dark.png");

  await page.goto("/clients");
  await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);
  await capture(page, "clients-dark.png");

  await page.goto("/planner");
  await expect(page.getByTestId("planner-workspace")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const darkPlannerText = await page.getByTestId("planner-workspace").evaluate((el) => getComputedStyle(el).color);
  expect(isLightRgb(darkPlannerText)).toBe(true);
  const darkShell = await page.getByTestId("planner-workspace").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(isDarkRgb(darkShell)).toBe(true);
  const darkCanvas = await page.getByTestId("planner-board").evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(darkCanvas).toContain("gradient");
  await capture(page, "planner-dark.png");
});

test("theme toggle switches to light and persists across reload", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Light theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(isLightRgb(await backgroundRgb(page))).toBe(true);
  await capture(page, "dashboard-light.png");

  await page.goto("/planner");
  await expect(page.getByTestId("planner-workspace")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const lightPlannerText = await page.getByTestId("planner-workspace").evaluate((el) => getComputedStyle(el).color);
  expect(isDarkText(lightPlannerText)).toBe(true);
  const lightShell = await page.getByTestId("planner-workspace").evaluate((el) => getComputedStyle(el).backgroundColor);
  const lightShellRgb = lightShell.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  expect(Number(lightShellRgb?.[1] ?? 0)).toBeGreaterThan(230);
  const lightCanvas = await page.getByTestId("planner-board").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(isLightRgb(lightCanvas)).toBe(true);
  await capture(page, "planner-light.png");
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Appearance" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Dark", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Light", exact: true })).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(isLightRgb(await backgroundRgb(page))).toBe(true);

  await page.getByRole("button", { name: "Dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);
});

test("theme preference stays with each signed-in user", async ({ browser }) => {
  const prisma = new PrismaClient();
  const password = "theme-user-password";
  const userA = await prisma.user.create({
    data: {
      email: "theme-a@ulix.test",
      name: "Theme A",
      role: "member",
      passwordHash: await hashPassword(password),
    },
  });
  const userB = await prisma.user.create({
    data: {
      email: "theme-b@ulix.test",
      name: "Theme B",
      role: "member",
      passwordHash: await hashPassword(password),
    },
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.locator("#email").fill(userA.email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    await expect
      .poll(async () => (await prisma.user.findUniqueOrThrow({ where: { id: userA.id } })).themePreference)
      .toBe("light");

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByText("You have signed out.")).toBeVisible();
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

    await page.locator("#email").fill(userB.email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userB.id } })).themePreference).toBe("dark");

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByText("You have signed out.")).toBeVisible();

    await page.locator("#email").fill(userA.email);
    await page.locator("#password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Clients", exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    expect(isLightRgb(await backgroundRgb(page))).toBe(true);
  } finally {
    await context.close();
    await prisma.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } });
    await prisma.$disconnect();
  }
});
