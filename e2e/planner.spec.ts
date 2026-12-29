import "./env";
import { mkdir } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";

async function shot(page: Page, name: string) {
  const dir = process.env.ULIXDESK_E2E_ARTIFACTS;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}`, fullPage: true });
}

async function openPlanner(page: Page) {
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Planner" }).click();
  await expect(page).toHaveURL(/\/planner/);
  await expect(page.getByTestId("planner-workspace")).toBeVisible();
}

test("every role sees Planner and can open the workspace", async ({ browser }) => {
  const prisma = new PrismaClient();
  const roles = [
    { email: "owner@ulix.test", role: "owner", name: "E2E Owner" },
    { email: "admin-planner@ulix.test", role: "admin", name: "Ada Admin" },
    { email: "manager-planner@ulix.test", role: "manager", name: "Morgan Manager" },
    { email: "member-planner@ulix.test", role: "member", name: "Mia Member" },
  ] as const;
  for (const person of roles) {
    if (person.email === "owner@ulix.test") continue;
    await prisma.user.create({
      data: { email: person.email, name: person.name, role: person.role, passwordHash: "unused" },
    });
  }
  try {
    for (const person of roles) {
      const context = await browser.newContext();
      await signIn(context, prisma, person.email);
      const page = await context.newPage();
      await page.goto("/clients");
      const nav = page.getByRole("navigation", { name: "Primary" });
      await expect(nav.getByRole("link", { name: "Planner" })).toBeVisible();
      const labels = (await nav.locator("a").allTextContents()).map((label) => label.trim());
      if (person.role === "member") {
        expect(labels.slice(0, 3)).toEqual(["My Desk", "Projects", "Planner"]);
      } else {
        expect(labels.slice(0, 4)).toEqual(["Overview", "My Desk", "Projects", "Planner"]);
      }
      await openPlanner(page);
      await context.close();
    }
  } finally {
    await prisma.$disconnect();
  }
});

test("boards, inbox, cards, and privacy work across users", async ({ browser }, testInfo) => {
  test.setTimeout(180_000);
  const prisma = new PrismaClient();
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@ulix.test" } });
  const member = await prisma.user.create({
    data: { email: "planner-member@ulix.test", name: "Pat Planner", role: "member", passwordHash: "unused" },
  });
  const teammate = await prisma.user.create({
    data: { email: "planner-teammate@ulix.test", name: "Tess Teammate", role: "member", passwordHash: "unused" },
  });
  const project = await prisma.project.create({ data: { name: "Ulix Website", billable: true } });

  const ownerContext = await browser.newContext();
  const memberContext = await browser.newContext();
  const teammateContext = await browser.newContext();
  try {
    await signIn(memberContext, prisma, member.email);
    const page = await memberContext.newPage();
    await page.goto("/planner");
    await expect(page.getByTestId("planner-workspace")).toBeVisible();

    await page.getByRole("button", { name: "Switch boards" }).click();
    const switchModal = page.getByTestId("switch-boards-modal");
    await expect(switchModal).toBeVisible();
    await switchModal.getByRole("button", { name: "+ New board" }).click();
    await switchModal.getByLabel("Board title").fill("Launch board");
    await switchModal.getByRole("button", { name: "Shared", exact: true }).click();
    await expect(switchModal.getByRole("button", { name: "Deep ocean" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Background" })).toHaveCount(0);
    await switchModal.getByRole("button", { name: "Create board" }).click();
    await expect(page.getByRole("heading", { name: "Launch board" })).toBeVisible();
    await expect(page.getByText("Shared", { exact: true }).first()).toBeVisible();

    await page.getByRole("button", { name: "Share" }).click();
    await page.getByLabel("Invite").selectOption({ label: "Tess Teammate" });
    await expect(page.getByTestId("share-panel").getByText("Tess Teammate")).toBeVisible();

    await page.getByRole("button", { name: "+ Add another list" }).click();
    await page.getByLabel("Headline", { exact: true }).selectOption({ label: "Ulix Website" });
    await page.getByRole("button", { name: "Add list" }).click();
    await expect(page.getByRole("heading", { name: /Ulix Website/ })).toBeVisible();

    await page.getByRole("button", { name: "+ Add another list" }).click();
    await page.getByLabel("Headline", { exact: true }).selectOption({ label: "Custom headline" });
    await page.getByLabel("List title").fill("Doing");
    await page.getByRole("button", { name: "Add list" }).click();
    await expect(page.getByRole("heading", { name: /Doing/ })).toBeVisible();

    const todo = page.locator("[data-list-title='Ulix Website']");
    await todo.getByRole("button", { name: "List actions" }).click();
    await todo.getByRole("button", { name: "Rename" }).click();
    await todo.getByLabel("Headline", { exact: true }).selectOption({ label: "Custom headline" });
    await todo.getByLabel("List title").fill("To do");
    await todo.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("heading", { name: /To do/ })).toBeVisible();

    const renamed = page.locator("[data-list-title='To do']");
    await renamed.getByRole("button", { name: "+ Add a card" }).click();
    await expect(renamed.getByLabel("Headline", { exact: true })).toHaveCount(0);
    await expect(renamed.getByLabel("Project or custom headline")).toHaveCount(0);
    await renamed.getByLabel("Title").fill("Ship homepage");
    await renamed.locator("textarea[name=shortDescription]").fill("Visible on the card face");
    await expect(renamed.getByTestId("description-count")).toHaveText("24/50000");
    await renamed.getByRole("button", { name: "Add a card" }).click();
    const shipCard = page.getByRole("heading", { name: "Ship homepage" }).locator("xpath=ancestor::article[1]");
    await expect(shipCard).toBeVisible();
    await expect(shipCard.getByText("Visible on the card face")).toBeVisible();
    await shot(page, "planner-board.png");

    await page.getByRole("heading", { name: "Ship homepage" }).click();
    await page.getByTestId("card-detail-modal").getByRole("button", { name: "Edit" }).click();
    await expect(page.getByTestId("card-edit-modal")).toBeVisible();
    await expect(page.getByTestId("card-edit-modal").getByLabel("Headline", { exact: true })).toHaveCount(0);
    await expect(page.getByTestId("card-edit-modal").getByLabel("Project or custom headline")).toHaveCount(0);
    await shot(page, "planner-card-edit.png");
    await page.getByTestId("card-edit-modal").getByLabel("Title").fill("Ship homepage v2");
    await page.getByTestId("card-edit-modal").locator("textarea[name=shortDescription]").fill("Edited on the card face");
    await page.getByTestId("card-edit-modal").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("heading", { name: "Ship homepage v2" })).toBeVisible();
    await expect(page.getByText("Edited on the card face")).toBeVisible();

    await page.getByRole("heading", { name: "Ship homepage v2" }).click();
    await page.getByTestId("card-detail-modal").getByRole("button", { name: "Edit" }).click();
    await page.getByTestId("card-edit-modal").getByLabel("Move to list").selectOption({ label: "Doing" });
    await expect(page.locator("[data-list-title='Doing']").getByRole("heading", { name: "Ship homepage v2" })).toBeVisible();

    await page.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(page.getByTestId("planner-inbox")).toBeVisible();
    await expect(page.getByTestId("planner-board")).toBeVisible();
    await shot(page, "planner-inbox-board.png");

    await page.getByTestId("planner-inbox").getByRole("button", { name: "+ Add a card" }).click();
    await expect(page.getByTestId("planner-inbox").getByLabel("Headline", { exact: true })).toHaveCount(0);
    await expect(page.getByTestId("planner-inbox").getByLabel("Project or custom headline")).toHaveCount(0);
    await page.getByTestId("planner-inbox").getByLabel("Title").fill("Inbox capture");
    await page.getByTestId("planner-inbox").locator("textarea[name=shortDescription]").fill("From inbox");
    await page.getByTestId("planner-inbox").getByRole("button", { name: "Add a card" }).click();
    await expect(page.getByRole("heading", { name: "Inbox capture" })).toBeVisible();
    await page.getByTestId("planner-inbox").getByLabel("Move to board list").selectOption({ label: "To do" });
    await expect(page.locator("[data-list-title='To do']").getByRole("heading", { name: "Inbox capture" })).toBeVisible();
    await expect(page.getByTestId("planner-inbox").getByRole("heading", { name: "Inbox capture" })).toHaveCount(0);

    await page.getByRole("button", { name: "Board", exact: true }).click();
    await expect(page.getByTestId("planner-board")).toHaveCount(0);
    await expect(page.getByTestId("planner-inbox")).toBeVisible();
    await page.getByRole("button", { name: "Board", exact: true }).click();
    await expect(page.getByTestId("planner-board")).toBeVisible();
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(page.getByTestId("planner-inbox")).toHaveCount(0);
    await expect(page.getByTestId("planner-board")).toBeVisible();
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
    await page.reload();
    await expect(page.getByTestId("planner-inbox")).toBeVisible();
    await expect(page.getByTestId("planner-board")).toBeVisible();

    await page.getByRole("button", { name: "Switch boards" }).click();
    await expect(switchModal).toBeVisible();
    await shot(page, "planner-switch-boards.png");
    await switchModal.getByLabel("Search your boards").fill("Launch");
    await expect(switchModal.getByRole("button", { name: /Launch board/ }).first()).toBeVisible();
    await switchModal.getByRole("button", { name: "My Boards" }).click();
    await expect(switchModal.getByText("Recent")).toBeVisible();
    await switchModal.getByRole("button", { name: "Shared with Me" }).click();
    await switchModal.getByRole("button", { name: "All", exact: true }).click();
    await switchModal.getByRole("button", { name: "+ New board" }).click();
    await switchModal.getByLabel("Board title").fill("Private notes");
    await switchModal.getByRole("button", { name: "Private", exact: true }).click();
    await switchModal.getByRole("button", { name: "Create board" }).click();
    await expect(page.getByRole("heading", { name: "Private notes" })).toBeVisible();
    const privateUrl = page.url();

    await page.getByTestId("planner-inbox").getByRole("button", { name: "Inbox settings" }).click();
    await expect(page.getByTestId("inbox-settings")).toBeVisible();
    await expect(page.getByText("WhatsApp is coming in a future update.")).toBeVisible();
    await expect(page.getByText("Inbox is only visible to you")).toBeVisible();
    await page.getByTestId("inbox-settings").getByRole("button", { name: "Close" }).click();

    await signIn(teammateContext, prisma, teammate.email);
    const teammatePage = await teammateContext.newPage();
    await teammatePage.goto("/planner");
    await expect(teammatePage.getByRole("heading", { name: "Launch board" })).toBeVisible();
    await teammatePage.goto(privateUrl);
    await expect(teammatePage.getByRole("heading", { name: "Private notes" })).toHaveCount(0);
    await expect(teammatePage.getByRole("heading", { name: "Inbox capture" })).toHaveCount(0);

    await signIn(ownerContext, prisma, owner.email);
    const ownerPage = await ownerContext.newPage();
    await ownerPage.goto(privateUrl);
    await expect(ownerPage.getByRole("heading", { name: "Private notes" })).toHaveCount(0);
    await ownerPage.goto("/planner");
    await expect(ownerPage.getByRole("heading", { name: "Launch board" })).toHaveCount(0);
    await ownerPage.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(ownerPage.getByRole("heading", { name: "Inbox capture" })).toHaveCount(0);
  } finally {
    await ownerContext.close();
    await memberContext.close();
    await teammateContext.close();
    await prisma.$disconnect();
  }
  void testInfo;
  void project;
});
