import { e2ePort } from "./env";
import http from "node:http";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "../src/lib/password";
import { signIn } from "./auth";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test("staff invites a customer who submits, replies, and stays isolated", async ({ browser }) => {
  const prisma = new PrismaClient();
  const staffContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const customerAContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const customerBContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(staffContext, prisma);
    await staffContext.grantPermissions(["clipboard-read", "clipboard-write"]);
    const staffPage = await staffContext.newPage();
    await staffPage.goto("/desk");
    await staffPage.getByRole("link", { name: "Customers" }).click();
    await expect(staffPage.getByRole("heading", { name: "Customers", exact: true, level: 1 })).toBeVisible();

    await staffPage.getByLabel("Name").fill("Ada Lovelace");
    await staffPage.getByLabel("Email").fill("ada.portal@example.com");
    await staffPage.getByLabel("Company").fill("Analytical Engines");
    await staffPage.getByRole("button", { name: "Create invite" }).click();
    await expect(staffPage.getByRole("button", { name: "Copy invite link" })).toBeVisible();
    const inviteUrl = (await staffPage.locator("p.break-all").textContent())?.trim() ?? "";
    expect(inviteUrl).toContain("/portal/invite/");
    await staffPage.getByRole("button", { name: "Copy invite link" }).click();
    await expect(staffPage.getByRole("button", { name: "Copied" })).toBeVisible();
    await expect(staffPage.getByText("Ada Lovelace")).toBeVisible();

    const customerA = await customerAContext.newPage();
    await customerA.goto(inviteUrl);
    await expect(customerA.getByRole("heading", { name: "Activate account" })).toBeVisible();
    await customerA.getByLabel("Password", { exact: true }).fill("portal-pass");
    await customerA.getByLabel("Confirm password").fill("portal-pass");
    await customerA.getByRole("button", { name: "Activate account" }).click();
    await expect(customerA.getByRole("heading", { name: "My Tickets" })).toBeVisible();
    await expect(customerA.getByText("No tickets yet")).toBeVisible();

    await customerA.getByRole("link", { name: "Submit a request" }).first().click();
    await expect(customerA.getByRole("heading", { name: "Submit a request" })).toBeVisible();
    await customerA.getByLabel("Email confirmation to").fill("ada.portal@example.com");
    await customerA.getByLabel("Summary").fill("Portal checkout is broken");
    await customerA.getByLabel("Website URL").fill("https://shop.example.com");
    await customerA.getByRole("textbox", { name: "What are the details of your request?" }).click();
    await customerA.keyboard.type("Please restore checkout.");
    await customerA.getByLabel("Due date").fill("2026-12-31");
    await customerA.getByLabel("Urgency").selectOption("HIGH");
    await customerA.getByLabel("Attachment").setInputFiles({
      name: "portal.png",
      mimeType: "image/png",
      buffer: PNG_1X1,
    });
    await customerA.getByRole("button", { name: "Submit a request" }).click();
    await expect(customerA.getByRole("heading", { name: "Portal checkout is broken" })).toBeVisible();
    await expect(customerA.getByRole("img", { name: "portal.png" })).toBeVisible();
    const ticketUrl = customerA.url();
    const ticketId = ticketUrl.split("/").pop() ?? "";

    await customerA.goto("/portal");
    await expect(customerA.getByRole("link", { name: "Portal checkout is broken" })).toBeVisible();

    await staffPage.goto("/desk");
    await staffPage.getByRole("link", { name: "Portal checkout is broken" }).click();
    await expect(staffPage.getByText("Portal", { exact: true })).toBeVisible();
    await expect(staffPage.getByText("Ada Lovelace")).toBeVisible();
    await expect(staffPage.getByText("Analytical Engines")).toBeVisible();
    await staffPage.getByRole("tab", { name: "Customer Comments" }).click();
    await staffPage.getByLabel("Customer comment").fill("We are looking into this.");
    await staffPage.getByRole("button", { name: "Send customer comment" }).click();
    await expect(staffPage.getByText("We are looking into this.")).toBeVisible();
    await staffPage.getByRole("button", { name: "Waiting for Customer" }).click();
    await expect(staffPage.getByText("Waiting for Customer").first()).toBeVisible();

    await customerA.goto(`/portal/tickets/${ticketId}`);
    await expect(customerA.getByText("We are looking into this.")).toBeVisible();
    await customerA.getByLabel("Reply").fill("Here is a screenshot description.");
    await customerA.getByRole("button", { name: "Send reply" }).click();
    await expect(customerA.getByText("Here is a screenshot description.")).toBeVisible();
    await expect(customerA.getByText("Customer Responded").first()).toBeVisible();

    const customerStatus = customerA.locator("[data-desk-status]").first();
    async function customerReplies(body: string, expected: string) {
      await customerA.getByLabel("Reply").fill(body);
      await customerA.getByRole("button", { name: "Send reply" }).click();
      await expect(customerA.getByText(body)).toBeVisible();
      await expect(customerStatus).toHaveText(expected);
    }

    await staffPage.reload();
    await staffPage.getByRole("button", { name: "In Progress", exact: true }).click();
    await expect(staffPage.locator("[data-desk-status]").first()).toHaveText("In Progress");
    await customerA.reload();
    await expect(customerStatus).toHaveText("In Progress");
    await customerReplies("One more detail while you work.", "Customer Responded");

    for (const [status, label] of [
      ["COMPLETED", "Completed"],
      ["CANCELLED", "Cancelled"],
    ] as const) {
      await prisma.deskTicket.update({ where: { id: ticketId }, data: { status } });
      await customerA.reload();
      await expect(customerStatus).toHaveText(label);
      await customerReplies(`A note after it was ${label}.`, label);
      expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticketId } })).status).toBe(status);
    }
    await customerA.goto("/portal");
    await expect(customerA.locator("[data-desk-status]")).toHaveText(["Cancelled"]);

    const customerB = await prisma.deskCustomer.create({
      data: {
        email: "bob.portal@example.com",
        name: "Bob Customer",
        passwordHash: await hashPassword("portal-pass"),
      },
    });
    const customerBPage = await customerBContext.newPage();
    await customerBPage.goto("/portal/login");
    await customerBPage.getByLabel("Email").fill("bob.portal@example.com");
    await customerBPage.getByLabel("Password").fill("portal-pass");
    await customerBPage.getByRole("button", { name: "Sign in" }).click();
    await expect(customerBPage.getByRole("heading", { name: "My Tickets" })).toBeVisible();
    const forbiddenTicket = await customerBPage.goto(`/portal/tickets/${ticketId}`);
    expect(forbiddenTicket?.status()).toBe(404);
    const attachment = await prisma.deskTicketAttachment.findFirstOrThrow({
      where: { ticketId },
    });
    const forbiddenFile = await customerBPage.request.get(
      `/api/portal/tickets/${ticketId}/attachments/${attachment.id}`,
    );
    expect(forbiddenFile.status()).toBe(404);

    await customerA.goto("/desk");
    await expect(customerA).toHaveURL(/\/login/);
    await customerA.goto("/dashboard");
    await expect(customerA).toHaveURL(/\/login/);
    void customerB;
  } finally {
    await staffContext.close();
    await customerAContext.close();
    await customerBContext.close();
    await prisma.deskTicketComment.deleteMany();
    await prisma.deskTicketAttachment.deleteMany();
    await prisma.deskTicket.deleteMany();
    await prisma.deskCustomerSession.deleteMany();
    await prisma.deskCustomerInvite.deleteMany();
    await prisma.deskCustomer.deleteMany();
    await prisma.$disconnect();
  }
});

function locationFor(host: string, path: string) {
  return new Promise<{ status: number; location: string }>((resolve, reject) => {
    http
      .get({ hostname: "127.0.0.1", port: e2ePort, path, headers: { host } }, (response) => {
        response.resume();
        resolve({ status: response.statusCode ?? 0, location: response.headers.location ?? "" });
      })
      .on("error", reject);
  });
}

test("bare /tickets on support hosts goes to the portal, not staff sign-in", async () => {
  for (const host of ["support.ulixdigital.com", "staging.support.ulixdigital.com"]) {
    expect(await locationFor(host, "/tickets")).toEqual({ status: 307, location: "/portal/login" });
    // Next drops the trailing slash before the host rewrite runs.
    expect(await locationFor(host, "/tickets/")).toEqual({ status: 308, location: "/tickets" });
  }
});

test("Asia/Colombo timestamps hydrate without React errors", async ({ browser }) => {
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
    await signIn(staffContext, prisma);
    const staffPage = await staffContext.newPage();
    const staffErrors = await collectPageErrors(staffPage);
    const ticket = await prisma.deskTicket.create({
      data: {
        reporterEmail: "tz@example.com",
        summary: "Timezone hydration check",
        source: "INTERNAL",
      },
    });
    await staffPage.goto(`/desk/${ticket.id}`);
    await expect(staffPage.getByRole("heading", { name: "Timezone hydration check" })).toBeVisible();
    await staffPage.waitForTimeout(500);
    await staffPage.goto("/desk");
    await expect(staffPage.getByRole("link", { name: "Timezone hydration check" })).toBeVisible();
    await staffPage.waitForTimeout(500);
    expect(staffErrors.filter((item) => /hydrat|#418|Minified React error/i.test(item))).toEqual([]);

    const customer = await prisma.deskCustomer.create({
      data: {
        email: "tz.customer@example.com",
        name: "TZ Customer",
        passwordHash: await hashPassword("portal-pass"),
      },
    });
    const portalTicket = await prisma.deskTicket.create({
      data: {
        reporterEmail: customer.email,
        summary: "Portal timezone check",
        source: "PORTAL",
        customerId: customer.id,
      },
    });
    const customerPage = await customerContext.newPage();
    const portalErrors = await collectPageErrors(customerPage);
    await customerPage.goto("/portal/login");
    await customerPage.getByLabel("Email").fill(customer.email);
    await customerPage.getByLabel("Password").fill("portal-pass");
    await customerPage.getByRole("button", { name: "Sign in" }).click();
    await expect(customerPage.getByRole("heading", { name: "My Tickets" })).toBeVisible();
    await expect(customerPage.getByRole("link", { name: "Portal timezone check" })).toBeVisible();
    await customerPage.waitForTimeout(500);
    await customerPage.goto(`/portal/tickets/${portalTicket.id}`);
    await expect(customerPage.getByRole("heading", { name: "Portal timezone check" })).toBeVisible();
    await customerPage.waitForTimeout(500);
    expect(portalErrors.filter((item) => /hydrat|#418|Minified React error/i.test(item))).toEqual([]);
    expect(staffErrors).toEqual([]);
    expect(portalErrors).toEqual([]);
  } finally {
    await staffContext.close();
    await customerContext.close();
    await prisma.deskTicket.deleteMany({
      where: { summary: { in: ["Timezone hydration check", "Portal timezone check"] } },
    });
    await prisma.deskCustomer.deleteMany({ where: { email: "tz.customer@example.com" } });
    await prisma.$disconnect();
  }
});
