import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { e2eEmail, e2ePassword } from "./env";

async function backgroundRgb(page: Page) {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

function isDarkRgb(color: string) {
  const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return false;
  const [r, g, b] = match.slice(1).map(Number);
  return r < 50 && g < 55 && b < 60;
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
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);
  await capture(page, "login-dark.png");

  await signIn(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);
  await expect(page.getByRole("group", { name: "Theme" })).toBeVisible();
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
  await capture(page, "planner-dark.png");
});

test("theme toggle switches to light and persists across reload", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: "Light" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(isLightRgb(await backgroundRgb(page))).toBe(true);
  await capture(page, "dashboard-light.png");

  await page.goto("/planner");
  await expect(page.getByTestId("planner-workspace")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const lightPlannerText = await page.getByTestId("planner-workspace").evaluate((el) => getComputedStyle(el).color);
  expect(isLightRgb(lightPlannerText)).toBe(true);
  await capture(page, "planner-light.png");
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(isLightRgb(await backgroundRgb(page))).toBe(true);

  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(isDarkRgb(await backgroundRgb(page))).toBe(true);
});
