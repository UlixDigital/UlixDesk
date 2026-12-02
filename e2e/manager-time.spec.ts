import "./env";
import { mkdir } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { addCalendarDays, todayInTimeZone } from "../src/lib/time-zone";
import { signIn } from "./auth";

async function shot(page: Page, name: string) {
  const dir = process.env.ULIXDESK_E2E_ARTIFACTS;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}`, fullPage: true });
}

const day = addCalendarDays(todayInTimeZone("Asia/Colombo"), -1);

test("a manager adds and deletes time for another member", async ({ browser }) => {
  const prisma = new PrismaClient();
  const manager = await prisma.user.create({
    data: { email: "manager-time@ulix.test", name: "Morgan Manager", role: "manager", passwordHash: "unused" },
  });
  const member = await prisma.user.create({
    data: { email: "sam-time@ulix.test", name: "Sam Member", role: "member", passwordHash: "unused" },
  });
  const project = await prisma.project.create({
    data: { name: "Manager Time Project", billable: true },
  });
  const note = "Covering Sam's morning";
  const context = await browser.newContext();
  try {
    await signIn(context, prisma, manager.email);
    const page = await context.newPage();
    await page.goto(`/timesheets?user=${member.id}&date=${day}`);
    await page.getByRole("link", { name: "Add time" }).first().click();
    await expect(page).toHaveURL(/\/timesheets\/new\?/);
    const createUrl = new URL(page.url());
    expect(createUrl.searchParams.get("date")).toBe(day);
    expect(createUrl.searchParams.get("user")).toBe(member.id);
    await expect(page.getByLabel("Person")).toHaveValue(member.id);
    await expect(page.getByRole("option", { name: "Sam Member" })).toHaveCount(1);
    await shot(page, "manager-new-entry-person.png");

    await page.locator("#entry-project").selectOption(project.id);
    await page.locator("#entry-start").fill("09:00");
    await page.locator("#entry-end").fill("10:00");
    await page.locator("#entry-note").fill(note);
    await page.getByRole("button", { name: "Save time" }).click();
    await expect(page).toHaveURL(/\/timesheets\?/);
    const savedUrl = new URL(page.url());
    expect(savedUrl.pathname).toBe("/timesheets");
    expect(savedUrl.searchParams.get("date")).toBe(day);
    expect(savedUrl.searchParams.get("user")).toBe(member.id);
    await expect(page.getByText(note)).toBeVisible();
    await expect(page.getByLabel("Person")).toHaveValue(member.id);

    const saved = await prisma.timeEntry.findFirstOrThrow({ where: { note } });
    expect(saved.userId).toBe(member.id);
    const added = await prisma.timeChange.findFirstOrThrow({
      where: { timeEntryId: saved.id, action: "added" },
    });
    expect(added.actorId).toBe(manager.id);
    expect(added.entryUserId).toBe(member.id);

    await page.getByRole("button", { name: new RegExp(`Delete .*${project.name}`) }).click();
    await page.getByRole("button", { name: "Delete entry" }).click();
    await expect(page.getByText(note)).toHaveCount(0);
    expect(await prisma.timeEntry.findUnique({ where: { id: saved.id } })).toBeNull();
    const removed = await prisma.timeChange.findFirstOrThrow({
      where: { timeEntryId: saved.id, action: "deleted" },
    });
    expect(removed.actorId).toBe(manager.id);
    expect(removed.entryUserId).toBe(member.id);
  } finally {
    await context.close();
    await prisma.$executeRawUnsafe(`ALTER TABLE "TimeChange" DISABLE TRIGGER "time_change_no_delete"`);
    await prisma.timeChange.deleteMany({
      where: { OR: [{ actorId: { in: [manager.id, member.id] } }, { entryUserId: { in: [manager.id, member.id] } }] },
    });
    await prisma.$executeRawUnsafe(`ALTER TABLE "TimeChange" ENABLE TRIGGER "time_change_no_delete"`);
    await prisma.timeEntry.deleteMany({ where: { projectId: project.id } });
    await prisma.project.delete({ where: { id: project.id } });
    await prisma.session.deleteMany({ where: { userId: { in: [manager.id, member.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [manager.id, member.id] } } });
    await prisma.$disconnect();
  }
});

test("a member cannot create a time entry for someone else", async ({ browser }) => {
  const prisma = new PrismaClient();
  const member = await prisma.user.create({
    data: { email: "member-forge@ulix.test", name: "Mia Member", role: "member", passwordHash: "unused" },
  });
  const other = await prisma.user.create({
    data: { email: "other-forge@ulix.test", name: "Other Member", role: "member", passwordHash: "unused" },
  });
  const project = await prisma.project.create({
    data: { name: "Member Forge Project", billable: true },
  });
  const note = "Forged member time";
  const context = await browser.newContext();
  try {
    await signIn(context, prisma, member.email);
    const page = await context.newPage();
    await page.goto(`/timesheets/new?date=${day}&user=${other.id}`);
    await expect(page.getByLabel("Person")).toHaveCount(0);
    await page.locator("#entry-project").selectOption(project.id);
    await page.locator("#entry-start").fill("09:00");
    await page.locator("#entry-end").fill("10:00");
    await page.locator("#entry-note").fill(note);
    await page.locator("form").filter({ has: page.locator("#entry-note") }).evaluate((form, userId) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = "userId";
      input.value = String(userId);
      form.append(input);
    }, other.id);
    const response = await Promise.all([
      page.waitForResponse((result) => result.request().method() === "POST"),
      page.getByRole("button", { name: "Save time" }).click(),
    ]).then(([result]) => result);
    expect(response.status()).toBe(403);
    await expect(page.getByRole("heading", { name: "Add time" })).toBeVisible();
    expect(await prisma.timeEntry.count({ where: { note } })).toBe(0);
  } finally {
    await context.close();
    await prisma.$executeRawUnsafe(`ALTER TABLE "TimeChange" DISABLE TRIGGER "time_change_no_delete"`);
    await prisma.timeChange.deleteMany({
      where: { OR: [{ actorId: { in: [member.id, other.id] } }, { entryUserId: { in: [member.id, other.id] } }] },
    });
    await prisma.$executeRawUnsafe(`ALTER TABLE "TimeChange" ENABLE TRIGGER "time_change_no_delete"`);
    await prisma.timeEntry.deleteMany({ where: { projectId: project.id } });
    await prisma.project.delete({ where: { id: project.id } });
    await prisma.session.deleteMany({ where: { userId: { in: [member.id, other.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [member.id, other.id] } } });
    await prisma.$disconnect();
  }
});
