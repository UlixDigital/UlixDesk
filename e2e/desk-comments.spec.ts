import "./env";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "../src/lib/password";
import { e2eEmail } from "./env";
import { signIn } from "./auth";

async function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

async function capture(page: Page, name: string) {
  const dir = process.env.ULIXDESK_E2E_ARTIFACTS;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name), fullPage: false });
}

test("internal notes, customer comments, portal isolation, and customer reporter", async ({ browser }) => {
  const prisma = new PrismaClient();
  const staffContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    timezoneId: "Asia/Colombo",
  });
  const customerContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    timezoneId: "Asia/Colombo",
  });
  try {
    await prisma.user.updateMany({ where: { email: e2eEmail }, data: { themePreference: "dark" } });
    const customer = await prisma.deskCustomer.create({
      data: {
        email: "reporter.notes@example.com",
        name: "Nia Reporter",
        company: "Northwind",
        passwordHash: await hashPassword("portal-pass"),
      },
    });
    await signIn(staffContext, prisma);
    const staffPage = await staffContext.newPage();
    const staffErrors = await collectPageErrors(staffPage);

    await staffPage.goto("/desk/new");
    await expect(staffPage.getByRole("heading", { name: "New ticket" })).toBeVisible();
    await staffPage.getByLabel("Customer / Reporter").selectOption(customer.id);
    await expect(staffPage.getByLabel("Email confirmation to")).toHaveValue(customer.email);
    await staffPage.getByLabel("Summary").fill("Internal notes stay off the portal");
    await staffPage.getByRole("button", { name: "Create ticket" }).click();
    await expect(staffPage.getByRole("heading", { name: "Internal notes stay off the portal" })).toBeVisible();
    await expect(staffPage.getByText("Nia Reporter")).toBeVisible();
    await expect(staffPage.getByText("reporter.notes@example.com")).toBeVisible();
    await expect(staffPage.getByText("Customer", { exact: true }).first()).toBeVisible();
    await expect(staffPage.getByRole("tab", { name: "Internal Notes" })).toHaveAttribute("aria-selected", "true");
    await expect(staffPage.getByText("Only visible to the Ulix team")).toBeVisible();

    await staffPage.getByLabel("Internal note").fill("Staff only investigation notes.");
    await staffPage.getByRole("button", { name: "Add internal note" }).click();
    await expect(staffPage.getByText("Staff only investigation notes.")).toBeVisible();
    await expect(staffPage.getByText("Internal Note", { exact: true })).toBeVisible();

    await staffPage.getByRole("tab", { name: "Customer Comments" }).click();
    await expect(staffPage.getByText("Visible to the customer on the support portal")).toBeVisible();
    await staffPage.getByLabel("Customer comment").fill("We are checking this for you.");
    await staffPage.getByRole("button", { name: "Send customer comment" }).click();
    await expect(staffPage.getByText("We are checking this for you.")).toBeVisible();
    await expect(staffPage.getByText("Customer Comment", { exact: true })).toBeVisible();

    await staffPage.getByRole("button", { name: "Customer Comments", exact: true }).click();
    await expect(staffPage.getByText("We are checking this for you.")).toBeVisible();
    await expect(staffPage.getByText("Staff only investigation notes.")).toHaveCount(0);
    await staffPage.getByRole("button", { name: "Internal Notes", exact: true }).click();
    await expect(staffPage.getByText("Staff only investigation notes.")).toBeVisible();
    await staffPage.getByRole("button", { name: "All", exact: true }).click();
    await expect(staffPage.getByText("Staff only investigation notes.")).toBeVisible();
    await expect(staffPage.getByText("We are checking this for you.")).toBeVisible();
    await staffPage.getByRole("tab", { name: "Internal Notes" }).click();
    await staffPage.getByRole("heading", { name: "Comments" }).scrollIntoViewIfNeeded();
    await staffPage.waitForTimeout(400);
    expect(staffErrors.filter((item) => /hydrat|#418|Minified React error/i.test(item))).toEqual([]);
    expect(staffErrors).toEqual([]);
    await capture(staffPage, "desk-comments-dark.png");

    await prisma.user.updateMany({ where: { email: e2eEmail }, data: { themePreference: "light" } });
    await staffPage.reload();
    await expect(staffPage.locator("html")).toHaveAttribute("data-theme", "light");
    await expect(staffPage.getByText("Internal Note", { exact: true })).toBeVisible();
    await expect(staffPage.getByRole("tab", { name: "Internal Notes" })).toBeVisible();
    await expect(staffPage.getByText("Nia Reporter")).toBeVisible();
    await staffPage.getByRole("heading", { name: "Comments" }).scrollIntoViewIfNeeded();
    await capture(staffPage, "desk-comments-light.png");

    const ticketUrl = staffPage.url();
    const ticketId = ticketUrl.split("/").pop() ?? "";
    const customerPage = await customerContext.newPage();
    const portalErrors = await collectPageErrors(customerPage);
    await customerPage.goto("/portal/login");
    await customerPage.getByLabel("Email").fill(customer.email);
    await customerPage.getByLabel("Password").fill("portal-pass");
    await customerPage.getByRole("button", { name: "Sign in" }).click();
    await expect(customerPage.getByRole("heading", { name: "My Tickets" })).toBeVisible();
    await customerPage.getByRole("link", { name: "Internal notes stay off the portal" }).click();
    await expect(customerPage.getByRole("heading", { name: "Internal notes stay off the portal" })).toBeVisible();
    await expect(customerPage.getByText("Nia Reporter", { exact: true })).toBeVisible();
    await expect(customerPage.getByText("We are checking this for you.")).toBeVisible();
    await expect(customerPage.getByText("Staff only investigation notes.")).toHaveCount(0);
    await expect(customerPage.getByText("Internal Note", { exact: true })).toHaveCount(0);
    await expect(customerPage.getByRole("tab", { name: "Internal Notes" })).toHaveCount(0);
    await customerPage.getByLabel("Reply").fill("Thanks for the update.");
    await customerPage.getByRole("button", { name: "Send reply" }).click();
    await expect(customerPage.getByText("Thanks for the update.")).toBeVisible();
    await customerPage.getByRole("heading", { name: "Comments" }).scrollIntoViewIfNeeded();
    await customerPage.waitForTimeout(400);
    expect(portalErrors.filter((item) => /hydrat|#418|Minified React error/i.test(item))).toEqual([]);
    expect(portalErrors).toEqual([]);
    await capture(customerPage, "portal-comments-dark.png");

    const stored = await prisma.deskTicketComment.findMany({
      where: { ticketId },
      orderBy: { createdAt: "asc" },
    });
    expect(stored.map((row) => row.visibility)).toEqual(["INTERNAL", "PUBLIC", "PUBLIC"]);
    expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticketId } })).customerId).toBe(customer.id);
  } finally {
    await staffContext.close();
    await customerContext.close();
    await prisma.deskTicketComment.deleteMany();
    await prisma.deskTicket.deleteMany();
    await prisma.deskCustomerSession.deleteMany();
    await prisma.deskCustomer.deleteMany({ where: { email: "reporter.notes@example.com" } });
    await prisma.user.updateMany({ where: { email: e2eEmail }, data: { themePreference: "dark" } });
    await prisma.$disconnect();
  }
});

test("editing the reporter email clears a previously selected customer", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const customer = await prisma.deskCustomer.create({
      data: {
        email: "picked.reporter@example.com",
        name: "Picked Reporter",
        passwordHash: await hashPassword("portal-pass"),
      },
    });
    await signIn(context, prisma);
    const page = await context.newPage();
    await page.goto("/desk/new");
    await page.getByLabel("Customer / Reporter").selectOption(customer.id);
    await expect(page.getByLabel("Email confirmation to")).toHaveValue(customer.email);
    await page.getByLabel("Email confirmation to").fill("manual.reporter@example.com");
    await expect(page.getByLabel("Customer / Reporter")).toHaveValue("");
    await page.getByLabel("Summary").fill("Manual reporter after customer pick");
    await page.getByRole("button", { name: "Create ticket" }).click();
    await expect(page.getByRole("heading", { name: "Manual reporter after customer pick" })).toBeVisible();
    await expect(page.getByText("manual.reporter@example.com")).toBeVisible();
    await expect(page.getByText("Picked Reporter")).toHaveCount(0);
    const ticketId = page.url().split("/").pop() ?? "";
    expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticketId } })).customerId).toBeNull();
  } finally {
    await context.close();
    await prisma.deskTicket.deleteMany({ where: { summary: "Manual reporter after customer pick" } });
    await prisma.deskCustomer.deleteMany({ where: { email: "picked.reporter@example.com" } });
    await prisma.$disconnect();
  }
});
