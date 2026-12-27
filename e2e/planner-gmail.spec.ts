import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";

async function openPlannerInbox(page: Page) {
  await page.goto("/planner");
  await expect(page.getByTestId("planner-workspace")).toBeVisible();
  const inbox = page.getByTestId("planner-inbox");
  if (!(await inbox.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
  }
  await expect(page.getByTestId("planner-inbox")).toBeVisible();
}

async function ensureBoard(page: Page) {
  await page.goto("/planner");
  await expect(page.getByTestId("planner-workspace")).toBeVisible();
  if (await page.getByRole("heading", { name: "Gmail board" }).isVisible().catch(() => false)) return;
  await page.getByRole("button", { name: "Switch boards" }).click();
  const modal = page.getByTestId("switch-boards-modal");
  await modal.getByRole("button", { name: "+ New board" }).click();
  await modal.getByLabel("Board title").fill("Gmail board");
  await modal.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("heading", { name: "Gmail board" })).toBeVisible();
  await page.getByRole("button", { name: "+ Add another list" }).click();
  await page.getByLabel("List title").fill("Doing");
  await page.getByRole("button", { name: "Add list" }).click();
  await expect(page.getByRole("heading", { name: /Doing/ })).toBeVisible();
}

async function connectMockAccount(page: Page, email: string) {
  await page.getByRole("button", { name: "Inbox settings" }).click();
  await expect(page.getByTestId("inbox-settings")).toBeVisible();
  await page.getByRole("link", { name: "Connect Gmail account" }).click();
  await expect(page.getByRole("heading", { name: "Mock Gmail sign-in" })).toBeVisible();
  await page.getByRole("link", { name: email }).click();
  await expect(page).toHaveURL(/gmail=connected/);
  await openPlannerInbox(page);
}

test("unconfigured Gmail sign-in shows a clean notice", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await page.goto("/planner?gmailSetup=unconfigured");
    await expect(page.getByTestId("planner-workspace")).toBeVisible();
    if (!(await page.getByTestId("planner-inbox").isVisible().catch(() => false))) {
      await page.getByRole("button", { name: "Inbox", exact: true }).click();
    }
    await expect(page.getByTestId("planner-inbox")).toBeVisible();
    await page.getByRole("button", { name: "Inbox settings" }).click();
    await expect(page.getByTestId("gmail-unconfigured")).toHaveText("Gmail sign-in not configured yet");
    await expect(page.getByRole("link", { name: "Connect Gmail account" })).toHaveCount(0);
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});

test("multi-account Gmail inbox stays private and does not reimport dismissed mail", async ({ browser }) => {
  test.setTimeout(180_000);
  const prisma = new PrismaClient();
  const member = await prisma.user.create({
    data: { email: "gmail-e2e-member@ulix.test", name: "Gia Gmail", role: "member", passwordHash: "unused" },
  });
  const other = await prisma.user.create({
    data: { email: "gmail-e2e-other@ulix.test", name: "Omar Other", role: "member", passwordHash: "unused" },
  });
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@ulix.test" } });
  const memberContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const otherContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const ownerContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(memberContext, prisma, member.email);
    const page = await memberContext.newPage();
    await ensureBoard(page);
    await openPlannerInbox(page);

    await page.getByTestId("planner-inbox").getByRole("button", { name: "+ Add a card" }).click();
    await page.getByTestId("planner-inbox").getByLabel("Title").fill("Manual capture");
    await page.getByTestId("planner-inbox").getByRole("button", { name: "Add a card" }).click();
    await expect(page.getByRole("heading", { name: "Manual capture" })).toBeVisible();

    await connectMockAccount(page, "anupa@ulixdigital.com");
    await connectMockAccount(page, "anupa@wsiwebenhancers.com");
    await page.getByTestId("planner-inbox").getByRole("button", { name: "Sync now" }).click();
    await expect(page.getByRole("heading", { name: "Ulix launch checklist" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "WSI invoice question" })).toBeVisible();
    await expect(page.getByTestId("gmail-domain-badge").filter({ hasText: "ulixdigital.com" }).first()).toBeVisible();
    await expect(page.getByTestId("gmail-domain-badge").filter({ hasText: "wsiwebenhancers.com" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Open in Gmail" }).first()).toHaveAttribute("target", "_blank");
    await expect(page.getByRole("heading", { name: "Weekly newsletter" })).toHaveCount(0);

    await page.getByTestId("planner-inbox").getByRole("button", { name: "Sync now" }).click();
    await expect(page.getByRole("heading", { name: "Ulix launch checklist" })).toHaveCount(1);

    const launch = page.getByRole("heading", { name: "Ulix launch checklist" }).locator("xpath=ancestor::article[1]");
    await launch.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByRole("heading", { name: "Ulix launch checklist" })).toHaveCount(0);
    await page.getByTestId("planner-inbox").getByRole("button", { name: "Sync now" }).click();
    await expect(page.getByRole("heading", { name: "Ulix launch checklist" })).toHaveCount(0);

    const wsi = page.getByRole("heading", { name: "WSI invoice question" }).locator("xpath=ancestor::article[1]");
    await wsi.getByLabel("Move to board list").selectOption({ label: "Doing" });
    await expect(page.locator("[data-list-title='Doing']").getByRole("heading", { name: "WSI invoice question" })).toBeVisible();
    await expect(page.getByTestId("planner-inbox").getByRole("heading", { name: "WSI invoice question" })).toHaveCount(0);
    await page.getByTestId("planner-inbox").getByRole("button", { name: "Sync now" }).click();
    await expect(page.getByTestId("planner-inbox").getByRole("heading", { name: "WSI invoice question" })).toHaveCount(0);

    await page.getByRole("button", { name: "Inbox settings" }).click();
    const settings = page.getByTestId("inbox-settings");
    await expect(settings.getByTestId("gmail-account-anupa@ulixdigital.com")).toBeVisible();
    await settings.getByLabel("Filter for anupa@ulixdigital.com").selectOption("STARRED");
    await settings.getByTestId("gmail-account-anupa@ulixdigital.com").getByRole("button", { name: "Sync now" }).click();
    await settings.getByRole("button", { name: "Close" }).click();
    await expect(page.getByRole("heading", { name: "Starred follow-up" })).toBeVisible();

    await page.getByRole("button", { name: "Inbox settings" }).click();
    await page.getByTestId("gmail-account-anupa@wsiwebenhancers.com").getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByTestId("gmail-account-anupa@wsiwebenhancers.com")).toHaveCount(0);
    await page.getByTestId("inbox-settings").getByRole("button", { name: "Close" }).click();
    await expect(page.locator("[data-list-title='Doing']").getByRole("heading", { name: "WSI invoice question" })).toBeVisible();

    await signIn(otherContext, prisma, other.email);
    const otherPage = await otherContext.newPage();
    await otherPage.goto("/planner");
    await otherPage.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(otherPage.getByRole("heading", { name: "Starred follow-up" })).toHaveCount(0);
    await expect(otherPage.getByRole("heading", { name: "Manual capture" })).toHaveCount(0);
    await otherPage.getByRole("button", { name: "Inbox settings" }).click();
    await expect(otherPage.getByTestId("gmail-account-anupa@ulixdigital.com")).toHaveCount(0);

    await signIn(ownerContext, prisma, owner.email);
    const ownerPage = await ownerContext.newPage();
    await ownerPage.goto("/planner");
    await ownerPage.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(ownerPage.getByRole("heading", { name: "Starred follow-up" })).toHaveCount(0);
    await ownerPage.getByRole("button", { name: "Inbox settings" }).click();
    await expect(ownerPage.getByTestId("gmail-account-anupa@ulixdigital.com")).toHaveCount(0);
  } finally {
    await memberContext.close();
    await otherContext.close();
    await ownerContext.close();
    await prisma.$disconnect();
  }
});

test("revoked Gmail grants show Reconnect needed", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await openPlannerInbox(page);
    await connectMockAccount(page, "revoked@ulix.test");
    await page.getByRole("button", { name: "Inbox settings" }).click();
    await page.getByTestId("gmail-account-revoked@ulix.test").getByRole("button", { name: "Sync now" }).click();
    await expect(page.getByTestId("gmail-account-revoked@ulix.test").getByText("Reconnect needed")).toBeVisible();
    await expect(page.getByRole("link", { name: "Reconnect" })).toBeVisible();
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});
