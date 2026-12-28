import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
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
