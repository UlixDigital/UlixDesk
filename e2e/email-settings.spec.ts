import { e2eDatabaseUrl, e2eInvoiceLinkKey, e2ePort, e2eSessionSecret } from "./env";
import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";
import { expect, test, type BrowserContext, type Page, type Request } from "@playwright/test";
import { signIn } from "./auth";
import { startSmtpSink } from "./smtp-sink";

/**
 * The main e2e server has no SMTP settings. The configured state runs on a
 * second server from the same build, pointed at a loopback SMTP sink.
 */
const CONFIGURED_PORT = e2ePort + 1;
const CONFIGURED_ORIGIN = `http://127.0.0.1:${CONFIGURED_PORT}`;
const SMTP_PASS = "e2e-smtp-app-password";
const FLOWS = [
  "Invoices & Quotations",
  "Customer Support Portal Invites",
  "Support Ticket & Customer Comment Updates",
  "Team Member Invites & Password Resets",
];
const ALL_ON = {
  emailInvoicesEnabled: true,
  emailPortalInvitesEnabled: true,
  emailTicketUpdatesEnabled: true,
  emailTeamInvitesEnabled: true,
};

const prisma = new PrismaClient();

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  await prisma.workspaceSettings.upsert({
    where: { id: "workspace" },
    update: { ...ALL_ON, timeZone: "Asia/Colombo" },
    create: { id: "workspace", defaultCurrency: "USD", timeZone: "Asia/Colombo" },
  });
});

test.afterAll(async () => {
  await prisma.workspaceSettings.update({ where: { id: "workspace" }, data: ALL_ON });
  await prisma.$disconnect();
});

function collectPageErrors(page: Page, errors: string[]) {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" || /hydrat/i.test(message.text())) errors.push(message.text());
  });
}

async function waitForHydration(page: Page) {
  await page.waitForFunction(() => {
    const button = document.querySelector("#email-flow-invoices");
    return Boolean(button && Object.keys(button).some((key) => key.startsWith("__react")));
  });
}

function card(page: Page) {
  return page.getByRole("region", { name: "Email Notifications" });
}

function flowSwitch(page: Page, name: string) {
  return card(page).getByRole("switch", { name, exact: true });
}

async function chooseTheme(page: Page, label: "Dark" | "Light") {
  await page.getByRole("button", { name: label, exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", label.toLowerCase());
}

test("owners see the card, and switches persist in Dark and Light", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, timezoneId: "Asia/Colombo" });
  const errors: string[] = [];
  try {
    await signIn(context, prisma);
    const page = await context.newPage();
    collectPageErrors(page, errors);
    await page.goto("/settings");
    await waitForHydration(page);

    for (const theme of ["Dark", "Light"] as const) {
      await chooseTheme(page, theme);
      await page.reload();
      await waitForHydration(page);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme.toLowerCase());

      await expect(card(page).getByText("Not configured", { exact: true })).toBeVisible();
      await expect(card(page).getByRole("switch")).toHaveCount(4);
      for (const name of FLOWS) await expect(flowSwitch(page, name)).toHaveAttribute("aria-checked", "true");
      await expect(card(page).getByRole("button", { name: "Send test email" })).toBeDisabled();
      await expect(card(page).getByText("Add the SMTP settings on the server")).toBeVisible();

      for (const name of FLOWS) {
        await flowSwitch(page, name).click();
        await expect(flowSwitch(page, name)).toHaveAttribute("aria-checked", "false");
      }
      await page.reload();
      await waitForHydration(page);
      for (const name of FLOWS) {
        await expect(flowSwitch(page, name)).toHaveAttribute("aria-checked", "false");
        await flowSwitch(page, name).click();
        await expect(flowSwitch(page, name)).toHaveAttribute("aria-checked", "true");
      }
      await page.reload();
      for (const name of FLOWS) await expect(flowSwitch(page, name)).toHaveAttribute("aria-checked", "true");
    }
    await chooseTheme(page, "Dark");
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test("managers and members cannot see the card or replay its save", async ({ browser }) => {
  const contexts: BrowserContext[] = [];
  const users = await Promise.all(
    (["manager", "member"] as const).map((role) =>
      prisma.user.create({
        data: { email: `email-${role}@ulix.test`, name: `Email ${role}`, role, passwordHash: "unused" },
      }),
    ),
  );
  try {
    const owner = await browser.newContext();
    contexts.push(owner);
    await signIn(owner, prisma);
    const ownerPage = await owner.newPage();
    await ownerPage.goto("/settings");
    await waitForHydration(ownerPage);

    // Record the request an owner's click makes, then send it again as someone else.
    const saving = ownerPage.waitForRequest((request) => request.method() === "POST" && "next-action" in request.headers());
    await flowSwitch(ownerPage, FLOWS[0]).click();
    const recorded: Request = await saving;
    await expect(flowSwitch(ownerPage, FLOWS[0])).toHaveAttribute("aria-checked", "false");
    await flowSwitch(ownerPage, FLOWS[0]).click();
    await expect(flowSwitch(ownerPage, FLOWS[0])).toHaveAttribute("aria-checked", "true");

    for (const user of users) {
      const context = await browser.newContext();
      contexts.push(context);
      await signIn(context, prisma, user.email);
      const page = await context.newPage();
      const errors: string[] = [];
      collectPageErrors(page, errors);
      await page.goto("/settings");
      await expect(page.getByRole("heading", { name: "Appearance" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Email Notifications" })).toHaveCount(0);
      await expect(page.getByRole("switch")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Send test email" })).toHaveCount(0);
      expect(errors).toEqual([]);

      const headers = await recorded.allHeaders();
      const replay = await context.request.post(recorded.url(), {
        headers: {
          accept: headers.accept,
          "content-type": headers["content-type"],
          "next-action": headers["next-action"],
          origin: headers.origin,
        },
        data: recorded.postDataBuffer()!,
      });
      expect(await replay.text()).toContain("Only owners and admins can manage email notifications.");
      const settings = await prisma.workspaceSettings.findUniqueOrThrow({ where: { id: "workspace" } });
      expect(settings.emailInvoicesEnabled).toBe(true);
    }
  } finally {
    for (const context of contexts) await context.close();
    await prisma.user.deleteMany({ where: { id: { in: users.map((user) => user.id) } } });
  }
});

async function startConfiguredServer(smtpPort: number) {
  const next = createRequire(__filename).resolve("next/dist/bin/next");
  const server = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", String(CONFIGURED_PORT)], {
    env: {
      ...process.env,
      DATABASE_URL: e2eDatabaseUrl,
      ULIXDESK_SESSION_SECRET: e2eSessionSecret,
      INVOICE_LINK_KEY: e2eInvoiceLinkKey,
      ULIXDESK_ENVIRONMENT: "test",
      ULIXDESK_PUBLIC_ORIGIN: CONFIGURED_ORIGIN,
      PORTAL_PUBLIC_URL: CONFIGURED_ORIGIN,
      INVOICE_SMTP_HOST: "127.0.0.1",
      INVOICE_SMTP_PORT: String(smtpPort),
      INVOICE_SMTP_USER: "mailer@ulix.test",
      INVOICE_SMTP_PASS: SMTP_PASS,
      INVOICE_SMTP_FROM: "support@ulix.test",
      INVOICE_SMTP_FROM_NAME: "Ulix Digital",
    },
    stdio: "ignore",
  });
  await expect
    .poll(async () => (await fetch(`${CONFIGURED_ORIGIN}/login`).catch(() => null))?.status, { timeout: 60_000 })
    .toBe(200);
  return server;
}

async function stop(server: ChildProcess | null) {
  if (!server || server.exitCode !== null) return;
  const closed = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  await closed;
}

test("with SMTP set up, mail follows the switches and Internal Notes are never sent", async ({ browser }) => {
  test.setTimeout(180_000);
  const sink = await startSmtpSink();
  let server: ChildProcess | null = null;
  const contexts: BrowserContext[] = [];
  const stamp = Date.now();
  const customerEmail = `mail-customer-${stamp}@client.test`;
  const client = await prisma.client.create({ data: { name: "Mail Paused Co", currency: "USD" } });
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: "owner@ulix.test" } });
  const day = new Date("2026-10-12T00:00:00.000Z");
  const invoice = await prisma.invoice.create({
    data: {
      number: "LE9901",
      clientId: client.id,
      status: "draft",
      currency: "USD",
      issueDate: day,
      dueDate: day,
      periodStart: day,
      periodEnd: day,
      grouping: "period",
      notes: "",
      bankDetails: "Bank",
      subtotalMinor: 1000,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor: 1000,
      createdById: owner.id,
    },
  });

  try {
    server = await startConfiguredServer(sink.port);
    const context = await browser.newContext({
      baseURL: CONFIGURED_ORIGIN,
      viewport: { width: 1280, height: 800 },
      timezoneId: "Asia/Colombo",
    });
    contexts.push(context);
    await signIn(context, prisma);
    const page = await context.newPage();
    const errors: string[] = [];
    collectPageErrors(page, errors);

    await page.goto("/settings");
    await waitForHydration(page);
    await expect(card(page).getByText("Configured: support@ulix.test")).toBeVisible();
    expect(await page.content()).not.toContain(SMTP_PASS);

    await card(page).getByRole("button", { name: "Send test email" }).click();
    await expect(card(page).getByRole("status")).toHaveText("Test email sent to owner@ulix.test.");
    expect(sink.messages.map((message) => message.to)).toEqual([["owner@ulix.test"]]);
    expect(sink.messages[0].body).toContain("Email is working");
    await card(page).getByRole("button", { name: "Send test email" }).click();
    await expect(card(page).getByRole("alert")).toContainText("Wait 30 seconds");
    expect(sink.messages).toHaveLength(1);

    const invite = async (email: string) => {
      await page.goto("/desk/customers");
      await page.getByLabel("Name").fill("Mail Customer");
      await page.getByLabel("Email").fill(email);
      await page.getByRole("button", { name: "Create invite" }).click();
      await expect(page.getByRole("button", { name: "Copy invite link" })).toBeVisible();
    };

    await page.goto("/settings");
    await waitForHydration(page);
    await flowSwitch(page, FLOWS[1]).click();
    await expect(flowSwitch(page, FLOWS[1])).toHaveAttribute("aria-checked", "false");
    await invite(`paused-${customerEmail}`);
    await expect(page.getByText("Email is paused in Settings. Copy the link and share it yourself.")).toBeVisible();
    expect(sink.messages).toHaveLength(1);

    await page.goto("/settings");
    await waitForHydration(page);
    await flowSwitch(page, FLOWS[1]).click();
    await expect(flowSwitch(page, FLOWS[1])).toHaveAttribute("aria-checked", "true");
    await invite(customerEmail);
    await expect(page.getByText(`Emailed to ${customerEmail}.`)).toBeVisible();
    await expect.poll(() => sink.messages.length).toBe(2);
    const inviteLink = new RegExp(`${CONFIGURED_ORIGIN}/portal/invite/[A-Za-z0-9_-]+`).exec(sink.messages[1].body)?.[0];
    expect(sink.messages[1].to).toEqual([customerEmail]);
    await expect(page.locator("p.break-all")).toHaveText(inviteLink!);

    const portal = await browser.newContext({ baseURL: CONFIGURED_ORIGIN });
    contexts.push(portal);
    const customerPage = await portal.newPage();
    collectPageErrors(customerPage, errors);
    await customerPage.goto(inviteLink!);
    await customerPage.getByLabel("Password", { exact: true }).fill("portal-pass");
    await customerPage.getByLabel("Confirm password").fill("portal-pass");
    await customerPage.getByRole("button", { name: "Activate account" }).click();
    await expect(customerPage.getByRole("heading", { name: "My Tickets" })).toBeVisible();

    const created = await portal.request.post("/api/portal/tickets", {
      data: { summary: "Mail flow request", detailsHtml: "<p>Please help.</p>" },
    });
    expect(created.status()).toBe(201);
    const ticketId = (await created.json()).ticket.id as string;
    await expect.poll(() => sink.messages.length).toBe(3);
    expect(sink.messages[2].to).toEqual(["support@ulix.test"]);
    expect(sink.messages[2].body).toContain(`${CONFIGURED_ORIGIN}/desk/${ticketId}`);

    const comment = (body: string, visibility: string) =>
      context.request.post(`/api/desk/tickets/${ticketId}/comments`, { data: { body, visibility } });
    expect((await comment("PRIVATE-NOTE do not send", "INTERNAL")).status()).toBe(201);
    expect((await comment("We are on it.", "PUBLIC")).status()).toBe(201);
    await expect.poll(() => sink.messages.length).toBe(4);
    expect(sink.messages[3].to).toEqual([customerEmail]);
    expect(sink.messages[3].body).toContain("We are on it.");
    expect(sink.messages.some((message) => message.body.includes("PRIVATE-NOTE"))).toBe(false);

    await page.goto("/settings");
    await waitForHydration(page);
    await flowSwitch(page, FLOWS[0]).click();
    await expect(flowSwitch(page, FLOWS[0])).toHaveAttribute("aria-checked", "false");
    await page.goto(`/invoices/${invoice.id}`);
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator("#invoice-mail-paused")).toContainText("paused in Settings");
    await expect(page.getByRole("button", { name: "Send email" })).toBeDisabled();

    expect(errors).toEqual([]);
  } finally {
    for (const context of contexts) await context.close();
    await stop(server);
    await sink.close();
    await prisma.deskTicketComment.deleteMany({ where: { ticket: { summary: "Mail flow request" } } });
    await prisma.deskTicket.deleteMany({ where: { summary: "Mail flow request" } });
    await prisma.deskCustomer.deleteMany({ where: { email: { contains: customerEmail } } });
    await prisma.deskCustomerInvite.deleteMany({ where: { email: { contains: customerEmail } } });
    await prisma.invoice.delete({ where: { id: invoice.id } });
    await prisma.client.delete({ where: { id: client.id } });
  }
});
