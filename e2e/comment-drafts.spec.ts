import "./env";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page, type Route } from "@playwright/test";
import { signIn } from "./auth";
import { e2eEmail } from "./env";

/** The browser logs this for the one comment request the test fails on purpose. */
const FORCED_FAILURE = /Failed to load resource.*500/;

function collectPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

/** Holds each comment POST until the test decides how it ends. */
async function holdCommentPosts(page: Page) {
  const held: Route[] = [];
  await page.route("**/comments", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    held.push(route);
  });
  return held;
}

async function capture(page: Page, name: string) {
  const dir = process.env.ULIXDESK_E2E_ARTIFACTS;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name) });
}

async function switchTabsWhileSending(page: Page, shot: string) {
  const held = await holdCommentPosts(page);
  const internalTab = page.getByRole("tab", { name: "Internal Notes" });
  const customerTab = page.getByRole("tab", { name: "Customer Comments" });
  const internalField = page.getByLabel("Internal note");
  const customerField = page.getByLabel("Customer comment");

  await internalField.fill("Private: the client's server password is rotating.");
  await page.getByRole("button", { name: "Add internal note" }).click();
  await expect(internalField).toHaveValue("");
  await expect(internalField).toBeDisabled();

  await customerTab.click();
  await expect(customerField).toHaveValue("");
  await expect(customerField).toBeEnabled();
  await expect(page.getByRole("button", { name: /customer comment$/i })).toBeEnabled();
  await capture(page, shot);

  await expect.poll(() => held.length).toBe(1);
  await held[0].fulfill({ status: 500, json: { error: "Server is busy." } });
  await expect(page.getByRole("alert").filter({ hasText: "Internal note not sent" })).toBeVisible();
  await expect(customerField).toHaveValue("");

  await internalTab.click();
  await expect(internalField).toHaveValue("Private: the client's server password is rotating.");
  await expect(internalField).toBeEnabled();

  await page.getByRole("button", { name: "Add internal note" }).click();
  await expect(internalField).toHaveValue("");
  await customerTab.click();
  await customerField.fill("We are looking into this.");
  await expect.poll(() => held.length).toBe(2);
  await held[1].continue();
  await expect(page.getByRole("listitem").filter({ hasText: "Private: the client's server password" })).toBeVisible();
  await expect(customerField).toHaveValue("We are looking into this.");
  await internalTab.click();
  await expect(internalField).toHaveValue("");
  await page.unroute("**/comments");
}

test("an internal note in flight never reaches the Customer Comments composer", async ({ browser }) => {
  test.setTimeout(180_000);
  const prisma = new PrismaClient();
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: e2eEmail } });
  const project = await prisma.project.create({ data: { name: "Draft Isolation Project" } });
  const task = await prisma.todo.create({
    data: { projectId: project.id, title: "Draft isolation task", createdById: owner.id },
  });
  const ticket = await prisma.deskTicket.create({
    data: { summary: "Draft isolation ticket", reporterEmail: "reporter@example.com", createdById: owner.id },
  });
  try {
    for (const theme of ["dark", "light"] as const) {
      await prisma.user.update({ where: { id: owner.id }, data: { themePreference: theme } });
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        timezoneId: "Asia/Colombo",
      });
      try {
        await signIn(context, prisma);
        for (const screen of [
          { name: "ticket", url: `/desk/${ticket.id}`, heading: "Draft isolation ticket" },
          { name: "task", url: `/boards/${project.id}?task=${task.id}`, heading: "Draft isolation task" },
        ]) {
          const page = await context.newPage();
          const errors = collectPageErrors(page);
          await page.goto(screen.url);
          await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
          await expect(page.getByRole("heading", { name: screen.heading })).toBeVisible();
          await switchTabsWhileSending(page, `comment-drafts-${screen.name}-${theme}.png`);
          expect(errors.filter((message) => FORCED_FAILURE.test(message))).toHaveLength(1);
          expect(errors.filter((message) => !FORCED_FAILURE.test(message))).toEqual([]);
          await page.close();
        }
        const notes = await prisma.deskTicketComment.findMany({ where: { ticketId: ticket.id } });
        expect(notes.every((note) => note.visibility === "INTERNAL")).toBe(true);
      } finally {
        await context.close();
      }
    }
  } finally {
    await prisma.deskTicket.delete({ where: { id: ticket.id } });
    await prisma.project.delete({ where: { id: project.id } });
    await prisma.user.update({ where: { id: owner.id }, data: { themePreference: "dark" } });
    await prisma.$disconnect();
  }
});
