import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./auth";

async function createBoardWithLists(page: Page) {
  await page.goto("/planner");
  await expect(page.getByTestId("planner-workspace")).toBeVisible();
  await page.getByRole("button", { name: "Switch boards" }).click();
  const switchModal = page.getByTestId("switch-boards-modal");
  await switchModal.getByRole("button", { name: "+ New board" }).click();
  await expect(switchModal.getByRole("button", { name: "Deep ocean" })).toHaveCount(0);
  await expect(switchModal.getByText("Background")).toHaveCount(0);
  await switchModal.getByLabel("Board title").fill("Polish board");
  await switchModal.getByRole("button", { name: "Create board" }).click();
  await expect(page.getByRole("heading", { name: "Polish board" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Background" })).toHaveCount(0);

  await page.getByRole("button", { name: "+ Add another list" }).click();
  await page.getByLabel("List title").fill("One card");
  await page.getByRole("button", { name: "Add list" }).click();
  const one = page.locator("[data-list-title='One card']");
  await one.getByRole("button", { name: "+ Add a card" }).click();
  await one.getByLabel("Title").fill("Solo");
  await one.getByRole("button", { name: "Add a card" }).click();
  await expect(one.getByRole("heading", { name: "Solo" })).toBeVisible();

  await page.getByRole("button", { name: "+ Add another list" }).click();
  await page.getByLabel("List title").fill("Four cards");
  await page.getByRole("button", { name: "Add list" }).click();
  const four = page.locator("[data-list-title='Four cards']");
  for (const title of ["A", "B", "C", "D"]) {
    await four.getByRole("button", { name: "+ Add a card" }).click();
    await four.getByLabel("Title").fill(title);
    await four.getByRole("button", { name: "Add a card" }).click();
    await expect(four.getByRole("heading", { name: title })).toBeVisible();
  }
}

test("planner lists hug their cards and the dock matches Trello", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await createBoardWithLists(page);

    const one = page.locator("[data-list-title='One card']");
    const four = page.locator("[data-list-title='Four cards']");
    const oneBox = await one.boundingBox();
    const fourBox = await four.boundingBox();
    const viewport = page.viewportSize();
    expect(oneBox).toBeTruthy();
    expect(fourBox).toBeTruthy();
    expect(oneBox!.height).toBeGreaterThan(120);
    expect(oneBox!.height).toBeLessThan(220);
    expect(oneBox!.height).toBeLessThan((viewport?.height ?? 800) * 0.45);
    expect(fourBox!.height).toBeGreaterThan(oneBox!.height + 80);
    expect(fourBox!.height).toBeLessThan((viewport?.height ?? 800) * 0.85);

    const addList = page.getByTestId("planner-add-list");
    const addBox = await addList.boundingBox();
    expect(addBox?.height ?? 0).toBeGreaterThan(36);
    expect(addBox?.height ?? 0).toBeLessThan(52);
    expect(Math.abs((addBox?.y ?? 0) - (oneBox?.y ?? 0))).toBeLessThan(8);

    const dock = page.getByTestId("planner-dock");
    await expect(dock.getByRole("button", { name: "Inbox", exact: true })).toBeVisible();
    await expect(dock.getByRole("button", { name: "Board", exact: true })).toBeVisible();
    await expect(dock.getByRole("button", { name: "Switch boards" })).toBeVisible();
    await expect(dock.getByRole("button", { name: "Planner", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Planner", exact: true })).toHaveCount(0);

    const boardTab = dock.getByRole("button", { name: "Board", exact: true });
    await expect(boardTab).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("dock-indicator-board")).toBeVisible();
    await expect(dock.getByRole("button", { name: "Inbox", exact: true })).toHaveAttribute("aria-pressed", "false");

    await dock.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(page.getByTestId("planner-inbox")).toBeVisible();
    await expect(dock.getByRole("button", { name: "Inbox", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("dock-indicator-inbox")).toBeVisible();
    await expect(boardTab).toHaveAttribute("aria-pressed", "true");

    await boardTab.click();
    await expect(page.getByTestId("planner-board")).toHaveCount(0);
    await expect(boardTab).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("dock-indicator-board")).toHaveCount(0);
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});

test("inbox and board sit in separate panes with a resize separator", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await createBoardWithLists(page);
    await page.getByRole("button", { name: "Inbox", exact: true }).click();
    await expect(page.getByTestId("planner-inbox")).toBeVisible();
    await expect(page.getByTestId("planner-board")).toBeVisible();

    const inboxHeader = page.getByTestId("planner-inbox-header");
    const boardHeader = page.getByTestId("planner-board-header");
    const inboxBox = await inboxHeader.boundingBox();
    const boardBox = await boardHeader.boundingBox();
    expect(inboxBox?.height ?? 0).toBeGreaterThan(50);
    expect(inboxBox?.height ?? 0).toBeLessThan(62);
    expect(Math.abs((inboxBox?.height ?? 0) - (boardBox?.height ?? 0))).toBeLessThan(2);
    expect(Math.abs((inboxBox?.y ?? 0) - (boardBox?.y ?? 0))).toBeLessThan(2);

    const inboxPane = await page.getByTestId("planner-inbox").boundingBox();
    const boardPane = await page.getByTestId("planner-board").boundingBox();
    expect((inboxPane?.x ?? 0) + (inboxPane?.width ?? 0)).toBeLessThan(boardPane?.x ?? 0);
    expect(inboxPane?.width ?? 0).toBeGreaterThan(230);
    expect(inboxPane?.width ?? 0).toBeLessThan(360);

    const separator = page.getByRole("separator", { name: "Resize Inbox and Board panes" });
    await expect(separator).toBeVisible();
    await expect(separator).toHaveAttribute("aria-orientation", "vertical");
    const handle = await separator.boundingBox();
    expect(handle?.width ?? 0).toBeGreaterThan(8);
    expect(handle?.width ?? 0).toBeLessThan(16);

    const startWidth = inboxPane?.width ?? 312;
    await separator.hover();
    await page.mouse.down();
    await page.mouse.move((handle?.x ?? 0) + 80, (handle?.y ?? 0) + 10);
    await page.mouse.up();
    const resized = await page.getByTestId("planner-inbox").boundingBox();
    expect(resized?.width ?? 0).toBeGreaterThan(startWidth + 40);
    expect(resized?.width ?? 0).toBeLessThanOrEqual(520);

    await page.getByRole("button", { name: "Board", exact: true }).click();
    await expect(page.getByTestId("planner-board")).toHaveCount(0);
    await expect(page.getByRole("separator", { name: "Resize Inbox and Board panes" })).toHaveCount(0);
    const soloInbox = await page.getByTestId("planner-inbox").boundingBox();
    expect(soloInbox?.width ?? 0).toBeGreaterThan(700);
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});

test("planner canvas is bluish in dark mode and white in light mode", async ({ browser }) => {
  const prisma = new PrismaClient();
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    await createBoardWithLists(page);

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const dark = await page.getByTestId("planner-board").evaluate((el) => {
      const style = getComputedStyle(el);
      return { image: style.backgroundImage, color: style.color };
    });
    expect(dark.image).toContain("gradient");
    expect(dark.image.toLowerCase()).toMatch(/31,\s*16,\s*140|#1f108c|8,\s*32,\s*71|#082047/);
    const toggleTrack = await page.getByRole("group", { name: "Theme" }).evaluate((el) => getComputedStyle(el).backgroundColor);
    const toggleRgb = toggleTrack.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    expect(toggleRgb).toBeTruthy();
    expect(Number(toggleRgb![1])).toBeLessThan(30);
    expect(Number(toggleRgb![2])).toBeLessThan(30);
    expect(Number(toggleRgb![3])).toBeLessThan(30);

    await page.getByRole("button", { name: "Light theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
    const light = await page.getByTestId("planner-board").evaluate((el) => {
      const style = getComputedStyle(el);
      return { color: style.backgroundColor, text: style.color, image: style.backgroundImage };
    });
    const rgb = light.color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    expect(rgb).toBeTruthy();
    expect(Number(rgb![1])).toBeGreaterThan(245);
    expect(Number(rgb![2])).toBeGreaterThan(245);
    expect(Number(rgb![3])).toBeGreaterThan(245);
    const text = light.text.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    expect(Number(text![1])).toBeLessThan(50);
    await expect(page.getByRole("button", { name: "Background" })).toHaveCount(0);
    await expect(page.getByTestId("planner-dock")).toBeVisible();
    await page.getByRole("button", { name: "Dark theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect
      .poll(async () => (await prisma.user.findUniqueOrThrow({ where: { email: "owner@ulix.test" } })).themePreference)
      .toBe("dark");
  } finally {
    await context.close();
    await prisma.$disconnect();
  }
});
