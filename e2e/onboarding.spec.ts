import "./env";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { signIn } from "./auth";
import { e2eOrigin } from "./env";

const prisma = new PrismaClient();
const themes = ["dark", "light"] as const;
type Theme = (typeof themes)[number];

test.afterAll(async () => {
  await prisma.$disconnect();
});

async function createUser(role: "owner" | "manager" | "member", theme: Theme) {
  return prisma.user.create({
    data: {
      email: `onboarding-${role}-${theme}-${Date.now()}@ulix.test`,
      name: `Onboarding ${role}`,
      role,
      themePreference: theme,
      passwordHash: "unused",
    },
  });
}

async function openAs(browser: Browser, email: string) {
  const context = await browser.newContext({
    timezoneId: "Asia/Colombo",
    viewport: { width: 1280, height: 800 },
  });
  await signIn(context, prisma, email);
  await context.addCookies([{ name: "ulixdesk-timezone", value: "Asia/Colombo", url: e2eOrigin }]);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return { context, page, errors };
}

async function removeClients(names: string[]) {
  const where = { client: { name: { in: names } } };
  await prisma.project.deleteMany({ where });
  await prisma.client.deleteMany({ where: { name: { in: names } } });
}

async function removeUser(id: string) {
  await prisma.session.deleteMany({ where: { userId: id } });
  await prisma.user.delete({ where: { id } });
}

async function openOnboarding(page: Page, theme: Theme) {
  await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Client Onboarding" }).click();
  await expect(page.getByRole("heading", { name: "Client Onboarding", level: 1 })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
}

for (const theme of themes) {
  test(`a manager onboards a new client with its projects (${theme})`, async ({ browser }) => {
    const manager = await createUser("manager", theme);
    const name = `Lagoon Labs ${theme}`;
    const { context, page, errors } = await openAs(browser, manager.email);
    try {
      await page.goto("/clients");
      const nav = page.getByRole("navigation", { name: "Primary" });
      await expect(nav.getByRole("link", { name: "Project Registry" })).toHaveAttribute("href", "/projects");
      await expect(nav.locator('a[href="/boards"]')).toHaveText("Projects");
      await openOnboarding(page, theme);
      await expect(page.getByRole("radio", { name: "Create new client" })).toBeChecked();
      await expect(page.getByText("Client details", { exact: true }).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: "Projects", exact: true })).toBeVisible();
      await expect(page.getByText("Step 1 of 2")).toHaveCount(0);
      await expect(page.getByText("Step 2 of 2")).toHaveCount(0);
      await expect(page.locator("#client-currency")).toHaveValue("USD");
      await expect(page.locator("#client-currency-hint")).toHaveText(
        "Hourly bill rates for this client will use this currency.",
      );
      await expect(page.locator("#client-currency-hint")).not.toContainText("already saved");

      const first = page.getByRole("group", { name: "Project 1" });
      const second = page.getByRole("group", { name: "Project 2" });
      await expect(first.getByRole("button", { name: /Remove/ })).toHaveCount(0);

      await page.getByRole("button", { name: "Complete onboarding" }).click();
      await expect(page.locator("#client-name-error")).toHaveText("Name is required.");
      await expect(first.getByText("Name is required.")).toBeVisible();
      await expect(page.locator("#client-name")).toBeFocused();
      expect(await prisma.client.count({ where: { name } })).toBe(0);

      await page.locator("#client-name").fill(name);
      await page.locator("#client-currency").selectOption("LKR");
      await page.locator("#client-email").fill("accounts@lagoon.test");
      await page.locator("#client-email").press("Enter");
      await page.locator("#client-phone").fill("+94 11 234 5678");
      await page.locator("#client-address").fill("12 Galle Road, Colombo");
      await page.locator("#client-billing-address").fill("PO Box 12, Colombo");

      // A bad project must not leave the valid client behind.
      await page.getByRole("button", { name: "Complete onboarding" }).click();
      await expect(first.getByText("Name is required.")).toBeVisible();
      await expect(page.locator("#client-name-error")).toHaveCount(0);
      await expect(page.locator("#client-name")).toHaveValue(name);
      await expect(page.locator("#client-currency")).toHaveValue("LKR");
      expect(await prisma.client.count({ where: { name } })).toBe(0);

      await first.getByLabel("Name").fill("Lagoon Website");
      await first.getByLabel("Description").fill("Marketing site and launch.");
      await page.getByRole("button", { name: "Add another project" }).click();
      await expect(second.getByLabel("Name")).toBeFocused();
      await second.getByLabel("Name").fill("Lagoon Support");
      await second.getByText("Billable", { exact: true }).click();
      await page.getByRole("button", { name: "Add another project" }).click();
      await page.getByRole("button", { name: "Remove project 3" }).click();
      await expect(page.getByRole("group", { name: "Project 3" })).toHaveCount(0);

      // Switching modes keeps what was typed.
      await page.getByText("Select existing client", { exact: true }).click();
      await expect(page.locator("#client-name")).toBeHidden();
      await page.getByText("Create new client", { exact: true }).click();
      await expect(page.locator("#client-name")).toHaveValue(name);

      await page.getByRole("button", { name: "Complete onboarding" }).click();
      await expect(page.getByRole("heading", { name: "Onboarding complete" })).toBeFocused();
      const summary = page.getByRole("region", { name: "Onboarding summary" });
      await expect(summary).toContainText(name);
      await expect(summary).toContainText("New client");
      await expect(summary.getByRole("listitem")).toHaveCount(2);
      await expect(summary.getByRole("listitem").nth(0)).toContainText("Lagoon Website");
      await expect(summary.getByRole("listitem").nth(0)).toContainText("Billable");
      await expect(summary.getByRole("listitem").nth(1)).toContainText("Lagoon Support");
      await expect(summary.getByRole("listitem").nth(1)).toContainText("Non-billable");
      await expect(summary.getByRole("link", { name: "Clients" })).toHaveAttribute("href", "/clients");
      await expect(summary.getByRole("link", { name: "Project Registry" })).toHaveAttribute("href", "/projects");
      await expect(page.locator("#timer-project")).toContainText("Lagoon Website");

      const client = await prisma.client.findFirstOrThrow({
        where: { name },
        include: { emails: true, projects: { orderBy: { name: "asc" } }, billRates: true, budget: true },
      });
      expect(client).toMatchObject({
        currency: "LKR",
        phone: "+94 11 234 5678",
        address: "12 Galle Road, Colombo",
        billingAddress: "PO Box 12, Colombo",
        billRates: [],
        budget: null,
      });
      expect(client.emails.map((email) => email.email)).toEqual(["accounts@lagoon.test"]);
      expect(client.projects.map((project) => [project.name, project.billable])).toEqual([
        ["Lagoon Support", false],
        ["Lagoon Website", true],
      ]);
      await expect(summary.getByText(name, { exact: true })).toBeVisible();
      await expect(summary.locator(`a[href="/clients/${client.id}/edit"]`)).toHaveCount(0);
      await expect(summary.getByRole("link", { name })).toHaveCount(0);
      for (const project of client.projects) {
        await expect(summary.getByRole("link", { name: `Board for ${project.name}` })).toHaveAttribute(
          "href",
          `/boards/${project.id}`,
        );
        await expect(summary.getByRole("link", { name: `Settings for ${project.name}` })).toHaveAttribute(
          "href",
          `/projects/${project.id}/edit`,
        );
      }

      await summary.getByRole("link", { name: "Project Registry" }).click();
      await expect(page.getByRole("link", { name: "Edit Lagoon Website" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Edit Lagoon Support" })).toBeVisible();
      await nav.getByRole("link", { name: "Clients" }).click();
      await expect(
        page.getByRole("region", { name: "Active clients" }).getByText(name, { exact: true }),
      ).toBeVisible();

      await openOnboarding(page, theme);
      await expect(page.locator("#client-name")).toHaveValue("");
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      await removeClients([name]);
      await removeUser(manager.id);
    }
  });

  test(`a manager saves budget and bill rate override from onboarding (${theme})`, async ({ browser }) => {
    const manager = await createUser("manager", theme);
    const owner = await createUser("owner", theme);
    const name = `Budget Rate ${theme}`;
    const { context, page, errors } = await openAs(browser, manager.email);
    try {
      await page.goto("/clients");
      await openOnboarding(page, theme);
      await page.locator("#client-name").fill(name);
      await page.locator("#client-currency").selectOption("LKR");

      const project = page.getByRole("group", { name: "Project 1" });
      await project.getByLabel("Name").fill("Colombo Retainer");
      await project.getByLabel("Description").fill("Launch support.");
      await project.locator("summary").filter({ hasText: "Budget" }).click();
      await project.getByLabel("Budget by").selectOption("cost");
      await expect(project.getByText("LKR", { exact: true }).first()).toBeVisible();
      await project.locator('[id$="-budget-amount"]').fill("25000.50");
      await project.getByLabel("Type").selectOption("monthly");
      await project.locator('[id$="-budget-starts-on"]').fill("2026-04-01");
      await project.locator('[id$="-budget-alert"]').fill("75");
      await project.locator('[id$="-budget-hard-stop"]').check();
      await project.locator("summary").filter({ hasText: "Bill rate override" }).click();
      await project.getByLabel("Hourly rate").fill("80.25");
      await project.locator('[id$="-rate-date"]').fill("2026-04-02");

      await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Invoices" })).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Quotations" })).toHaveCount(0);

      await page.getByRole("button", { name: "Complete onboarding" }).click();
      await expect(page.getByRole("heading", { name: "Onboarding complete" })).toBeVisible();

      const saved = await prisma.project.findFirstOrThrow({
        where: { name: "Colombo Retainer" },
        include: { budget: true, billRates: true, client: true },
      });
      expect(saved.client?.currency).toBe("LKR");
      expect(saved.budget).toMatchObject({
        basis: "cost",
        amount: 2500050,
        currency: "LKR",
        recurrence: "monthly",
        alertPercent: 75,
        hardStop: true,
      });
      expect(saved.billRates[0]).toMatchObject({ amountMinor: 8025, currency: "LKR" });

      await signIn(context, prisma, owner.email);
      await page.goto(`/projects/${saved.id}/edit`);
      await expect(page.locator("#budget-amount")).toHaveValue("25000.50");
      await expect(page.locator("#budget-basis")).toHaveValue("cost");
      await expect(page.locator("#budget-recurrence")).toHaveValue("monthly");
      await expect(page.getByText("Current rate")).toBeVisible();
      await expect(page.getByText("LKR 80.25 from Apr 2, 2026").first()).toBeVisible();
      await expect(page.getByRole("heading", { name: "Add a new rate override" })).toBeVisible();
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      await removeClients([name]);
      await removeUser(manager.id);
      await removeUser(owner.id);
    }
  });

  test(`an owner registers a project for an existing client (${theme})`, async ({ browser }) => {
    const owner = await createUser("owner", theme);
    const name = `Kandy Craft ${theme}`;
    const archivedName = `Retired Co ${theme}`;
    const client = await prisma.client.create({
      data: {
        name,
        currency: "GBP",
        emails: { create: [{ email: "hello@kandy.test", position: 0 }] },
        projects: { create: [{ name: "Kandy Store" }, { name: "Kandy Old", archivedAt: new Date() }] },
      },
    });
    await prisma.client.create({ data: { name: archivedName, archivedAt: new Date() } });
    const { context, page, errors } = await openAs(browser, owner.email);
    try {
      await page.goto("/clients");
      await openOnboarding(page, theme);
      await page.getByText("Select existing client", { exact: true }).click();
      const picker = page.locator("#onboarding-client");
      await expect(picker.locator("option", { hasText: archivedName })).toHaveCount(0);

      await page.getByRole("group", { name: "Project 1" }).getByLabel("Name").fill("Kandy Rebrand");
      await page.getByRole("button", { name: "Complete onboarding" }).click();
      await expect(page.locator("#onboarding-client-error")).toHaveText("Choose a client.");
      await expect(picker).toBeFocused();

      await picker.selectOption({ label: `${name} (GBP)` });
      const selected = page.getByRole("group", { name: "Selected client" });
      await expect(selected).toContainText("GBP");
      await expect(selected).toContainText("hello@kandy.test");
      await expect(selected.locator("dd").last()).toHaveText("1");

      await page.getByRole("button", { name: "Complete onboarding" }).click();
      const summary = page.getByRole("region", { name: "Onboarding summary" });
      await expect(summary).toContainText("Existing client");
      await expect(summary.getByRole("listitem")).toContainText("Kandy Rebrand");
      await expect(summary.getByRole("link", { name })).toHaveAttribute("href", `/clients/${client.id}/edit`);
      await expect(summary.getByRole("link", { name: "Board for Kandy Rebrand" })).toBeVisible();
      await expect(summary.getByRole("link", { name: "Settings for Kandy Rebrand" })).toBeVisible();
      expect(await prisma.project.count({ where: { clientId: client.id, name: "Kandy Rebrand" } })).toBe(1);
      expect(await prisma.client.count({ where: { name } })).toBe(1);

      await page.getByRole("button", { name: "Onboard another client" }).click();
      await page.getByText("Select existing client", { exact: true }).click();
      await picker.selectOption({ label: `${name} (GBP)` });
      await expect(selected.locator("dd").last()).toHaveText("2");
      expect(errors).toEqual([]);
    } finally {
      await context.close();
      await removeClients([name, archivedName]);
      await removeUser(owner.id);
    }
  });

  test(`a member is blocked from the page and the save (${theme})`, async ({ browser }) => {
    const member = await createUser("member", theme);
    const manager = await createUser("manager", theme);
    const name = `Blocked Co ${theme}`;
    const { context, page, errors } = await openAs(browser, member.email);
    // The browser logs the 403 this test asks for. Every other error still fails.
    const unexpected = () => errors.filter((message) => !/status of 403/.test(message));
    try {
      await page.goto("/clients");
      const nav = page.getByRole("navigation", { name: "Primary" });
      await expect(nav.getByRole("link", { name: "Project Registry" })).toBeVisible();
      await expect(nav.getByRole("link", { name: "Client Onboarding" })).toHaveCount(0);
      expect(errors).toEqual([]);

      const response = await page.goto("/onboarding");
      expect(response?.status()).toBe(403);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(page.getByRole("heading", { name: "You don't have access to this page" })).toBeVisible();
      await expect(page.locator("#client-name")).toHaveCount(0);
      expect(unexpected()).toEqual([]);

      // Post the real Server Action with a member's session: open the form as a
      // manager, then swap the cookie before saving.
      await signIn(context, prisma, manager.email);
      await page.goto("/onboarding");
      await page.locator("#client-name").fill(name);
      await page.getByRole("group", { name: "Project 1" }).getByLabel("Name").fill("Blocked work");
      await signIn(context, prisma, member.email);
      const saved = page.waitForResponse((reply) => reply.request().method() === "POST" && reply.url().endsWith("/onboarding"));
      await page.getByRole("button", { name: "Complete onboarding" }).click();
      expect((await saved).status()).toBe(403);
      await expect(page.getByRole("heading", { name: "You don't have access to this page" })).toBeVisible();
      expect(await prisma.client.count({ where: { name } })).toBe(0);
      expect(await prisma.project.count({ where: { name: "Blocked work" } })).toBe(0);
      expect(unexpected()).toEqual([]);
    } finally {
      await context.close();
      await removeClients([name]);
      await removeUser(member.id);
      await removeUser(manager.id);
    }
  });
}
