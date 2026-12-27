import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { signIn } from "./auth";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("sidebar groups Billing and Admin and shows Desk for every role", async ({ browser }) => {
  const prisma = new PrismaClient();
  const manager = await prisma.user.create({
    data: { email: "desk-manager@ulix.test", name: "Desk Manager", role: "manager", passwordHash: "unused" },
  });
  const member = await prisma.user.create({
    data: { email: "desk-member@ulix.test", name: "Desk Member", role: "member", passwordHash: "unused" },
  });

  const ownerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const managerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const memberContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(ownerContext, prisma);
    const ownerPage = await ownerContext.newPage();
    await ownerPage.goto("/dashboard");
    const ownerNav = ownerPage.getByRole("navigation", { name: "Primary" });
    await expect(ownerNav.getByRole("link", { name: "Desk" })).toBeVisible();
    await expect(ownerNav.getByRole("group", { name: "Billing" })).toBeVisible();
    await expect(ownerNav.getByRole("group", { name: "Admin" })).toBeVisible();
    await expect(ownerNav.getByRole("link", { name: "Invoices" })).toBeVisible();
    await expect(ownerNav.getByRole("link", { name: "Clients" })).toBeVisible();

    await signIn(managerContext, prisma, manager.email);
    const managerPage = await managerContext.newPage();
    await managerPage.goto("/dashboard");
    const managerNav = managerPage.getByRole("navigation", { name: "Primary" });
    await expect(managerNav.getByRole("link", { name: "Desk" })).toBeVisible();
    await expect(managerNav.getByRole("link", { name: "Reports" })).toBeVisible();
    await expect(managerNav.getByRole("link", { name: "Invoices" })).toHaveCount(0);
    await expect(managerNav.getByRole("link", { name: "Quotations" })).toHaveCount(0);

    await signIn(memberContext, prisma, member.email);
    const memberPage = await memberContext.newPage();
    await memberPage.goto("/clients");
    const memberNav = memberPage.getByRole("navigation", { name: "Primary" });
    await expect(memberNav.getByRole("link", { name: "Desk" })).toBeVisible();
    await expect(memberNav.getByRole("link", { name: "Invoices" })).toHaveCount(0);
    await expect(memberNav.getByRole("link", { name: "Quotations" })).toHaveCount(0);
    await memberNav.getByRole("link", { name: "Desk" }).click();
    await expect(memberPage.getByRole("heading", { name: "Desk", exact: true })).toBeVisible();
  } finally {
    await ownerContext.close();
    await managerContext.close();
    await memberContext.close();
    await prisma.session.deleteMany({ where: { userId: { in: [manager.id, member.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [manager.id, member.id] } } });
    await prisma.$disconnect();
  }
});

test("creates, filters, assigns, downloads, and transitions a Desk ticket", async ({ browser }) => {
  const prisma = new PrismaClient();
  const teammate = await prisma.user.create({
    data: { email: "desk-assignee@ulix.test", name: "Riley Assignee", role: "member", passwordHash: "unused" },
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await page.goto("/desk");
    await expect(page.getByRole("heading", { name: "Desk", exact: true })).toBeVisible();
    await page.getByRole("link", { name: "New ticket" }).click();
    await expect(page.getByRole("heading", { name: "New ticket" })).toBeVisible();

    await page.getByLabel("Email confirmation to").fill("reporter@ulix.test");
    await page.getByLabel("Summary").fill("Checkout button does nothing");
    await page.getByLabel("Website URL").fill("https://shop.example.com");
    await page.getByRole("textbox", { name: "What are the details of your request?" }).click();
    await page.getByRole("button", { name: "Bold" }).click();
    await page.keyboard.type("Please restore checkout.");
    await page.getByLabel("Due date").fill("2026-12-31");
    await page.getByLabel("Urgency").selectOption("HIGH");
    await page.getByLabel("Attachment").setInputFiles({
      name: "checkout.png",
      mimeType: "image/png",
      buffer: PNG_1X1,
    });
    await page.getByRole("button", { name: "Create ticket" }).click();
    await expect(page.getByRole("heading", { name: "Checkout button does nothing" })).toBeVisible();
    await expect(page.getByText(/^DESK-\d+$/).first()).toBeVisible();
    await expect(page.getByRole("img", { name: "checkout.png" })).toBeVisible();
    await expect(page.getByRole("link", { name: "checkout.png" })).toBeVisible();

    await page.getByRole("link", { name: "Desk", exact: true }).first().click();
    await page.getByPlaceholder("Search DESK key, summary, or email").fill("Checkout");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByRole("link", { name: "Checkout button does nothing" })).toBeVisible();
    await page.getByLabel("Urgency").selectOption("HIGH");
    await expect(page.getByRole("link", { name: "Checkout button does nothing" })).toBeVisible();
    await page.getByRole("link", { name: "Checkout button does nothing" }).click();
    await expect(page.getByRole("heading", { name: "Checkout button does nothing" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Attachments" })).toBeVisible();
    await expect(page.getByRole("link", { name: "checkout.png" })).toBeVisible();

    await page.getByLabel("Assignee").selectOption({ label: "Riley Assignee" });
    await expect(page.getByLabel("Assignee")).toHaveValue(teammate.id);

    const download = page.getByRole("link", { name: "checkout.png" });
    await expect(download).toBeVisible();
    const href = await download.getAttribute("href");
    expect(href).toBeTruthy();
    const file = await page.request.get(href!);
    expect(file.status()).toBe(200);
    expect(file.headers()["x-content-type-options"]).toBe("nosniff");

    await page.getByRole("button", { name: "Start Task" }).click();
    await expect(page.getByText("Task in Progress").first()).toBeVisible();
    await page.getByRole("button", { name: "Put on Hold" }).click();
    await expect(page.getByText("On Hold").first()).toBeVisible();
    await page.getByRole("button", { name: "Resume Task" }).click();
    await expect(page.getByText("Task in Progress").first()).toBeVisible();
    await page.getByRole("button", { name: "Changes Required" }).click();
    await expect(page.getByText("Changes Required").first()).toBeVisible();
    await page.getByRole("button", { name: "Resume Task" }).click();
    await page.getByRole("button", { name: "Completed by Dev Team" }).click();
    await expect(page.getByText("Completed by Dev Team").first()).toBeVisible();
    await page.getByRole("button", { name: "Completed & Closed" }).click();
    await expect(page.getByText("Done").first()).toBeVisible();
    await page.getByRole("button", { name: "Reopen Task" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByText("Cancelled").first()).toBeVisible();
  } finally {
    await context.close();
    await prisma.deskTicketAttachment.deleteMany();
    await prisma.deskTicket.deleteMany();
    await prisma.user.deleteMany({ where: { id: teammate.id } });
    await prisma.$disconnect();
  }
});
