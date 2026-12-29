import "./env";
import { mkdir } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";
import { deleteTimeChangesForTests } from "../src/lib/reset-test-db";
import { todayInTimeZone, zonedDayStart } from "../src/lib/time-zone";
import { signIn } from "./auth";

async function shot(page: Page, name: string) {
  const dir = process.env.ULIXDESK_E2E_ARTIFACTS;
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  await page.screenshot({ path: `${dir}/${name}`, fullPage: true });
}

test("a manager sees projects and other people's time, and not money", async ({ browser }) => {
  const prisma = new PrismaClient();
  const manager = await prisma.user.create({
    data: { email: "manager@ulix.test", name: "Morgan Manager", role: "manager", passwordHash: "unused" },
  });
  const member = await prisma.user.create({
    data: { email: "sam-manager@ulix.test", name: "Sam Member", role: "member", passwordHash: "unused" },
  });
  const client = await prisma.client.create({
    data: { name: "Harbor Co", currency: "JPY", address: "1 Dock Street" },
  });
  const project = await prisma.project.create({
    data: { name: "Manager Harbor Work", clientId: client.id, billable: true },
  });
  await prisma.billRate.create({
    data: {
      scope: "client",
      clientId: client.id,
      amountMinor: 424242,
      currency: "JPY",
      effectiveFrom: new Date("2020-01-01T00:00:00.000Z"),
      createdById: manager.id,
    },
  });
  const startedAt = new Date(zonedDayStart(todayInTimeZone("Asia/Colombo"), "Asia/Colombo").getTime() + 60 * 60 * 1000);
  const endedAt = new Date(startedAt.getTime() + 30 * 60 * 1000);
  await prisma.timeEntry.create({
    data: {
      projectId: project.id,
      userId: member.id,
      startedAt,
      endedAt,
      billable: true,
      note: "Sam drafted the homepage",
      source: "manual",
    },
  });

  const context = await browser.newContext();
  try {
    await signIn(context, prisma, manager.email);
    const page = await context.newPage();

    const home = await page.goto("/");
    expect(home?.status()).toBe(200);
    await expect(page).toHaveURL(/\/dashboard$/);
    const nav = page.getByRole("navigation", { name: "Primary" });
    await expect(nav.getByRole("link", { name: "Overview" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Clients" })).toBeVisible();
    await expect(nav.locator('a[href="/boards"]')).toBeVisible();
    await expect(nav.locator('a[href="/projects"]')).toBeVisible();
    await expect(nav.getByRole("link", { name: "Project Registry" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Client Onboarding" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Timesheets" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Reports" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Settings" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Invoices" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Quotations" })).toHaveCount(0);
    await expect(nav.getByRole("link", { name: "Team" })).toHaveCount(0);
    await expect(page.getByText("JPY")).toHaveCount(0);
    await shot(page, "manager-nav.png");

    await page.goto(`/timesheets?user=${member.id}`);
    await expect(page.getByRole("heading", { name: "Timesheets" })).toBeVisible();
    await expect(page.getByLabel("Person")).toHaveValue(member.id);
    await expect(page.getByText("Sam drafted the homepage")).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit Manager Harbor Work" })).toBeVisible();
    await expect(page.getByText("JPY")).toHaveCount(0);
    await expect(page.getByText("¥")).toHaveCount(0);
    await shot(page, "manager-timesheets.png");

    const edit = await page.goto(
      `/timesheets/${
        (
          await prisma.timeEntry.findFirstOrThrow({ where: { userId: member.id } })
        ).id
      }/edit`,
    );
    expect(edit?.status()).toBe(200);
    await expect(page.getByRole("heading", { name: "Edit time entry" })).toBeVisible();
    await expect(page.getByLabel("Note")).toHaveValue("Sam drafted the homepage");

    const projects = await page.goto("/projects");
    expect(projects?.status()).toBe(200);
    await expect(page.getByRole("link", { name: "Add project" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Edit Manager Harbor Work" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Archive/ })).toHaveCount(0);

    const invoices = await page.goto("/invoices");
    expect(invoices?.status()).toBe(403);
    await expect(page.getByRole("heading", { name: "You don't have access to this page" })).toBeVisible();
    await shot(page, "manager-invoices-403.png");

    expect((await page.goto("/quotations"))?.status()).toBe(403);
    expect((await page.goto("/team"))?.status()).toBe(403);
    expect((await page.goto("/reports/client-invoices"))?.status()).toBe(403);
    expect((await page.goto("/reports/invoice-aging"))?.status()).toBe(403);
    expect((await page.goto(`/invoices/missing/pdf`))?.status()).toBe(403);

    const reports = await page.goto("/reports");
    expect(reports?.status()).toBe(200);
    await expect(page.getByText("You see everyone's time.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Client invoices" })).toHaveCount(0);
    await expect(page.getByText(/amount in each currency/)).toHaveCount(0);
  } finally {
    await context.close();
    await deleteTimeChangesForTests(prisma);
    await prisma.billRate.deleteMany({ where: { clientId: client.id } });
    await prisma.timeEntry.deleteMany({ where: { projectId: project.id } });
    await prisma.project.delete({ where: { id: project.id } });
    await prisma.client.delete({ where: { id: client.id } });
    await prisma.session.deleteMany({ where: { userId: manager.id } });
    await prisma.user.deleteMany({ where: { id: { in: [manager.id, member.id] } } });
    await prisma.$disconnect();
  }
});
