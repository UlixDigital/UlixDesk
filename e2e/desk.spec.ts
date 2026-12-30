import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { signIn } from "./auth";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("sidebar groups DESK, ULIX SUPPORT, FINANCIALS, and ADMIN and shows Queue for every role", async ({ browser }) => {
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
    await expect(ownerNav.getByRole("link", { name: "Queue", exact: true })).toBeVisible();
    await expect(ownerNav.getByRole("link", { name: "My Desk", exact: true })).toBeVisible();
    await expect(ownerNav.getByRole("group", { name: "DESK" })).toBeVisible();
    await expect(ownerNav.getByRole("group", { name: "DESK" }).getByRole("link", { name: "Queue" })).toHaveCount(0);
    await expect(ownerNav.getByRole("group", { name: "ULIX SUPPORT" }).getByRole("link")).toHaveText(["Queue", "Insights"]);
    await expect(ownerNav.getByRole("group", { name: "FINANCIALS" })).toBeVisible();
    await expect(ownerNav.getByRole("group", { name: "ADMIN" })).toBeVisible();
    await expect(ownerNav.getByRole("link", { name: "Invoices" })).toBeVisible();
    await expect(ownerNav.getByRole("link", { name: "Clients" })).toBeVisible();

    await signIn(managerContext, prisma, manager.email);
    const managerPage = await managerContext.newPage();
    await managerPage.goto("/dashboard");
    const managerNav = managerPage.getByRole("navigation", { name: "Primary" });
    await expect(managerNav.getByRole("link", { name: "Queue", exact: true })).toBeVisible();
    await expect(managerNav.getByRole("group", { name: "DESK" })).toBeVisible();
    await expect(managerNav.getByRole("group", { name: "ULIX SUPPORT" }).getByRole("link")).toHaveText(["Queue", "Insights"]);
    await expect(managerNav.getByRole("group", { name: "FINANCIALS" })).toHaveCount(0);
    await expect(managerNav.getByRole("group", { name: "ADMIN" })).toBeVisible();
    await expect(managerNav.getByRole("link", { name: "Reports" })).toBeVisible();
    await expect(managerNav.getByRole("link", { name: "Invoices" })).toHaveCount(0);
    await expect(managerNav.getByRole("link", { name: "Quotations" })).toHaveCount(0);

    await signIn(memberContext, prisma, member.email);
    const memberPage = await memberContext.newPage();
    await memberPage.goto("/clients");
    const memberNav = memberPage.getByRole("navigation", { name: "Primary" });
    await expect(memberNav.getByRole("link", { name: "Queue", exact: true })).toBeVisible();
    await expect(memberNav.getByRole("group", { name: "DESK" })).toBeVisible();
    await expect(memberNav.getByRole("group", { name: "ULIX SUPPORT" }).getByRole("link")).toHaveText(["Queue"]);
    await expect(memberNav.getByRole("group", { name: "FINANCIALS" })).toHaveCount(0);
    await expect(memberNav.getByRole("group", { name: "ADMIN" })).toBeVisible();
    await expect(memberNav.getByRole("link", { name: "Invoices" })).toHaveCount(0);
    await expect(memberNav.getByRole("link", { name: "Quotations" })).toHaveCount(0);
    await memberNav.getByRole("link", { name: "Queue", exact: true }).click();
    await expect(memberPage.getByRole("heading", { name: "Support Queue", exact: true })).toBeVisible();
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
    await expect(page.getByRole("heading", { name: "Support Queue", exact: true })).toBeVisible();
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

    await page.getByRole("main").getByRole("link", { name: "Support Queue" }).click();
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

    const workflow = page.getByRole("region", { name: "Workflow" });
    const nextStep = workflow.getByRole("group", { name: "Next step" }).getByRole("button");
    const otherActions = workflow.getByRole("group", { name: "Other actions" }).getByRole("button");
    const status = page.locator("[data-desk-status]").first();
    async function move(button: string, expected: string) {
      await workflow.getByRole("button", { name: button, exact: true }).click();
      await expect(status).toHaveText(expected);
    }

    await expect(status).toHaveText("Open");
    await expect(nextStep).toHaveText(["In Progress"]);
    await expect(otherActions).toHaveText(["Escalated to Team Lead", "Waiting for Customer", "Cancel"]);
    await move("In Progress", "In Progress");
    await move("AI Review", "AI Review");
    await move("Human QA", "Human QA");
    await expect(nextStep).toHaveText(["Completed", "Changes Required"]);
    await expect(otherActions).toHaveText(["Escalated to Team Lead", "Waiting for Customer", "Cancel"]);
    await move("Changes Required", "Changes Required");
    await move("In Progress", "In Progress");
    await move("AI Review", "AI Review");
    await move("Human QA", "Human QA");
    await move("Completed", "Completed");
    await expect(workflow.getByRole("button")).toHaveText(["Reopen"]);
    await move("Reopen", "In Progress");
    await move("Escalated to Team Lead", "Escalated to Team Lead");
    await expect(nextStep).toHaveText(["In Progress", "AI Review", "Human QA"]);
    await move("Waiting for Customer", "Waiting for Customer");
    await move("Customer Responded", "Customer Responded");
    await move("Cancel", "Cancelled");
    await expect(workflow.getByRole("button")).toHaveText(["Reopen"]);
    await move("Reopen", "Open");

    await page.goto("/desk");
    const filter = page.getByRole("combobox", { name: "Status" });
    await expect(filter.locator("option")).toHaveText([
      "All statuses",
      "Open",
      "In Progress",
      "AI Review",
      "Human QA",
      "Changes Required",
      "Completed",
      "Escalated to Team Lead",
      "Waiting for Customer",
      "Customer Responded",
      "Cancelled",
    ]);
    await filter.selectOption("HUMAN_QA");
    await expect(page.getByRole("heading", { name: "No tickets match these filters" })).toBeVisible();
    await filter.selectOption("OPEN");
    await expect(page.getByRole("link", { name: "Checkout button does nothing" })).toBeVisible();
  } finally {
    await context.close();
    await prisma.deskTicketAttachment.deleteMany();
    await prisma.deskTicket.deleteMany();
    await prisma.user.deleteMany({ where: { id: teammate.id } });
    await prisma.$disconnect();
  }
});
