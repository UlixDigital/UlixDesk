import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { signIn } from "./auth";
import { e2eOrigin } from "./env";

async function createBoardWithCards(page: Page) {
  await page.goto("/planner");
  await expect(page.getByTestId("planner-workspace")).toBeVisible();
  await page.getByRole("button", { name: "Switch boards" }).click();
  const switchModal = page.getByTestId("switch-boards-modal");
  await switchModal.getByRole("button", { name: "+ New board" }).click();
  await switchModal.getByLabel("Board title").fill("Complete board");
  await switchModal.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("heading", { name: "Complete board" })).toBeVisible();

  await page.getByRole("button", { name: "+ Add another list" }).click();
  await page.getByLabel("List title").fill("Doing");
  await page.getByRole("button", { name: "Add list" }).click();
  const list = page.locator("[data-list-title='Doing']");
  for (const title of ["Keep open", "Finish this"]) {
    await list.getByRole("button", { name: "+ Add a card" }).click();
    await list.getByLabel("Title").fill(title);
    await list.getByRole("button", { name: "Add a card" }).click();
    await expect(list.getByRole("heading", { name: title })).toBeVisible();
  }
  return list;
}

test("planner cards can be marked complete and stay complete after reload", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    const list = await createBoardWithCards(page);

    const openCard = list.locator("article").filter({ hasText: "Keep open" });
    const doneCard = list.locator("article").filter({ hasText: "Finish this" });
    await expect(openCard.getByRole("button", { name: "Mark card complete" })).toHaveAttribute("aria-pressed", "false");
    await expect(doneCard.getByRole("button", { name: "Mark card complete" })).toBeVisible();

    await doneCard.getByRole("button", { name: "Mark card complete" }).click();
    await expect(page.getByTestId("card-detail-modal")).toHaveCount(0);
    await expect(doneCard).toHaveAttribute("data-completed", "true");
    await expect(doneCard.getByRole("button", { name: "Mark card incomplete" })).toHaveAttribute("aria-pressed", "true");
    await expect(doneCard.getByRole("heading", { name: "Finish this" })).toHaveClass(/line-through/);
    await expect(openCard).toHaveAttribute("data-completed", "false");

    await page.reload();
    await expect(page.getByTestId("planner-workspace")).toBeVisible();
    const reloadedDone = page.locator("article").filter({ hasText: "Finish this" });
    const reloadedOpen = page.locator("article").filter({ hasText: "Keep open" });
    await expect(reloadedDone).toHaveAttribute("data-completed", "true");
    await expect(reloadedDone.getByRole("button", { name: "Mark card incomplete" })).toHaveAttribute("aria-pressed", "true");
    await expect(reloadedDone.getByRole("heading", { name: "Finish this" })).toHaveClass(/line-through/);
    await expect(reloadedOpen).toHaveAttribute("data-completed", "false");

    await reloadedDone.getByRole("button", { name: "Mark card incomplete" }).click();
    await expect(reloadedDone).toHaveAttribute("data-completed", "false");
    await expect(reloadedDone.getByRole("button", { name: "Mark card complete" })).toHaveAttribute("aria-pressed", "false");
    await expect(reloadedDone.getByRole("heading", { name: "Finish this" })).not.toHaveClass(/line-through/);

    await page.reload();
    await expect(page.locator("article").filter({ hasText: "Finish this" })).toHaveAttribute("data-completed", "false");
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});

test("a non-member cannot toggle a planner card they cannot access", async ({ browser }) => {
  const prisma = new PrismaClient();
  const member = await prisma.user.create({
    data: { email: "complete-member@ulix.test", name: "Casey Complete", role: "member", passwordHash: "unused" },
  });
  const outsider = await prisma.user.create({
    data: { email: "complete-outsider@ulix.test", name: "Owen Outsider", role: "member", passwordHash: "unused" },
  });
  const memberContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const outsiderContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const anonymousContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(memberContext, prisma, member.email);
    const page = await memberContext.newPage();
    await createBoardWithCards(page);
    const card = page.locator("article").filter({ hasText: "Finish this" });
    const testId = await card.getAttribute("data-testid");
    const cardId = testId?.replace("planner-card-", "") ?? "";
    expect(cardId.length).toBeGreaterThan(0);

    const anonymous = await anonymousContext.request.post(`${e2eOrigin}/api/planner/cards/${cardId}/complete`, {
      headers: { "content-type": "application/json", origin: e2eOrigin },
      data: { completed: true },
      maxRedirects: 0,
    });
    expect(anonymous.status()).toBe(401);

    await signIn(outsiderContext, prisma, outsider.email);
    const forbidden = await outsiderContext.request.post(`${e2eOrigin}/api/planner/cards/${cardId}/complete`, {
      headers: { "content-type": "application/json", origin: e2eOrigin },
      data: { completed: true },
      maxRedirects: 0,
    });
    expect(forbidden.status()).toBe(403);

    const missing = await memberContext.request.post(`${e2eOrigin}/api/planner/cards/missing-card-id/complete`, {
      headers: { "content-type": "application/json", origin: e2eOrigin },
      data: { completed: true },
      maxRedirects: 0,
    });
    expect(missing.status()).toBe(404);

    const stored = await prisma.plannerCard.findUniqueOrThrow({ where: { id: cardId } });
    expect(stored.completed).toBe(false);

    const allowed = await memberContext.request.post(`${e2eOrigin}/api/planner/cards/${cardId}/complete`, {
      headers: { "content-type": "application/json", origin: e2eOrigin },
      data: { completed: true },
    });
    expect(allowed.status()).toBe(200);
    expect((await prisma.plannerCard.findUniqueOrThrow({ where: { id: cardId } })).completed).toBe(true);
  } finally {
    await memberContext.close();
    await outsiderContext.close();
    await anonymousContext.close();
    await prisma.$disconnect();
  }
});

async function expectCompleteButtonTopRight(card: Locator) {
  const cardBox = (await card.boundingBox())!;
  const title = card.getByRole("heading");
  const titleBox = (await title.boundingBox())!;
  const buttonBox = (await card.getByRole("button", { name: /^Mark card (complete|incomplete)$/ }).boundingBox())!;

  expect(buttonBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width);
  expect(await title.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  // 12px card padding plus the 1px border.
  expect(titleBox.x - cardBox.x).toBeCloseTo(13, 0);
  expect(cardBox.x + cardBox.width - (buttonBox.x + buttonBox.width)).toBeCloseTo(13, 0);
  expect(buttonBox.y - cardBox.y).toBeLessThanOrEqual(18);
  expect(buttonBox.width).toBe(18);
  expect(buttonBox.height).toBe(18);
}

test("the mark-complete button sits top right in dark and light themes", async ({ browser }) => {
  test.setTimeout(120_000);
  const prisma = new PrismaClient();
  const user = await prisma.user.create({
    data: { email: "complete-layout@ulix.test", name: "Lena Layout", role: "member", passwordHash: "unused" },
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: "Asia/Colombo" });
  try {
    await signIn(context, prisma, user.email);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });

    const list = await createBoardWithCards(page);
    const longTitle = `Prepare the revised homepage draft for the Wednesday client call ${"unbroken".repeat(8)}`;
    await list.getByRole("button", { name: "+ Add a card" }).click();
    await list.getByLabel("Title").fill(longTitle);
    await list.getByRole("button", { name: "Add a card" }).click();
    await expect(list.getByRole("heading", { name: longTitle })).toBeVisible();

    const titles = list.locator("article h3");
    const openCard = list.locator("article").filter({ hasText: "Keep open" });
    const card = list.locator("article").filter({ hasText: "Finish this" });
    const longCard = list.locator("article").filter({ hasText: longTitle });
    const modal = page.getByTestId("card-detail-modal");

    for (const theme of ["dark", "light"]) {
      if (theme === "light") {
        await page.getByRole("button", { name: "Light theme" }).click();
        await expect
          .poll(async () => (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).themePreference)
          .toBe("light");
        await page.reload();
      }
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(titles).toHaveText(["Keep open", "Finish this", longTitle]);
      for (const each of [openCard, card, longCard]) await expectCompleteButtonTopRight(each);

      await card.getByRole("button", { name: "Mark card complete" }).click();
      await expect(card).toHaveAttribute("data-completed", "true");
      await expect(card.getByRole("heading")).toHaveClass(/line-through/);
      await expect(card.getByRole("button", { name: "Mark card incomplete" })).toHaveCSS("color", "rgb(255, 255, 255)");
      await expect(modal).toHaveCount(0);
      await expectCompleteButtonTopRight(card);
      await card.getByRole("button", { name: "Mark card incomplete" }).click();
      await expect(card).toHaveAttribute("data-completed", "false");
      await expect(card.getByRole("heading")).not.toHaveClass(/line-through/);
      await expect(modal).toHaveCount(0);

      await card.getByRole("button", { name: "Move up" }).click();
      await expect(titles).toHaveText(["Finish this", "Keep open", longTitle]);
      await expect(modal).toHaveCount(0);
      await card.getByRole("button", { name: "Move down" }).click();
      await expect(titles).toHaveText(["Keep open", "Finish this", longTitle]);
      await expect(modal).toHaveCount(0);

      await card.getByRole("heading").click();
      await expect(modal.getByRole("heading", { name: "Finish this" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(modal).toHaveCount(0);
    }

    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});
