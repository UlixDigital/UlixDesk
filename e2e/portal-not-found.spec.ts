import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { hashPassword } from "../src/lib/password";
import { e2ePort } from "./env";

const supportHost = "support.ulixdigital.com";
const supportOrigin = `http://${supportHost}:${e2ePort}`;

test.use({ launchOptions: { args: [`--host-resolver-rules=MAP ${supportHost} 127.0.0.1`] } });

test("unknown portal addresses on a support host stay on the portal", async ({ page }) => {
  for (const path of ["/portal/nope", "/portal/tickets", "/portal/tickets/a/b", "/portal/invite", "/invite"]) {
    const response = await page.goto(`${supportOrigin}${path}`);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByText("Support Portal")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe(path);
  }
  await page.getByRole("link", { name: "Go to My Tickets" }).click();
  await expect(page).toHaveURL(`${supportOrigin}/portal/login`);
});

test("a customer opening a missing ticket stays on the portal", async ({ page }) => {
  const prisma = new PrismaClient();
  const email = "missing.ticket@example.com";
  try {
    await prisma.deskCustomer.create({
      data: { email, name: "Missing Ticket", passwordHash: await hashPassword("portal-pass") },
    });
    await page.goto("/portal/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("portal-pass");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "My Tickets" })).toBeVisible();

    const response = await page.goto("/portal/tickets/does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await page.getByRole("link", { name: "Go to My Tickets" }).click();
    await expect(page.getByRole("heading", { name: "My Tickets" })).toBeVisible();
  } finally {
    await prisma.deskCustomer.deleteMany({ where: { email } });
    await prisma.$disconnect();
  }
});
