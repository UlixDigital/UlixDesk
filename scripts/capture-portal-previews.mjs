/**
 * Capture 1280×800 Desk Slice 2 preview screenshots.
 * Writes to ULIXDESK_PREVIEW_DIR (default /opt/cursor/artifacts).
 * Not part of the Playwright e2e suite.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import { chromium } from "@playwright/test";

const origin = process.env.ULIXDESK_PREVIEW_ORIGIN ?? "http://127.0.0.1:3100";
const outDir = process.env.ULIXDESK_PREVIEW_DIR ?? "/opt/cursor/artifacts";
const sessionSecret = process.env.ULIXDESK_SESSION_SECRET ?? "e2e-session-secret-at-least-32-characters";
const ownerEmail = process.env.ULIXDESK_BOOTSTRAP_EMAIL ?? "owner@ulix.test";
const SESSION_COOKIE = "ulixdesk_session";
const ARGON2ID = 2;

const PNG_PREVIEW = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAGAAAAAwCAIAAABhdOiYAAAAVklEQVR42u3QQQkAAAgEsItjJnMa0Ab+hcESLNXDIQoECRIkSJAgQYIQJEiQIEGCBAlCkCBBggQJEiQIQYIECRIkSJAgQQgSJEiQIEGCBCFIkCBBgn5YGgjNPFKVX7gAAAAASUVORK5CYII=",
  "base64",
);

const prisma = new PrismaClient();

function base64UrlEncode(bytes) {
  return Buffer.from(bytes).toString("base64url");
}

async function signSessionCookie(token, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token));
  return `${token}.${base64UrlEncode(mac)}`;
}

async function hashPassword(password) {
  return hash(password, {
    algorithm: ARGON2ID,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
}

async function staffCookie() {
  const user = await prisma.user.findUniqueOrThrow({ where: { email: ownerEmail } });
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      expiresAt: new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000),
      createdAt: now,
      lastSeenAt: now,
      rotatedAt: now,
    },
  });
  return signSessionCookie(token, sessionSecret);
}

async function seed() {
  const owner = await prisma.user.findUniqueOrThrow({ where: { email: ownerEmail } });
  await prisma.user.update({ where: { id: owner.id }, data: { themePreference: "dark" } });

  const customer = await prisma.deskCustomer.upsert({
    where: { email: "ada.preview@example.com" },
    update: { name: "Ada Lovelace", company: "Analytical Engines", active: true },
    create: {
      email: "ada.preview@example.com",
      name: "Ada Lovelace",
      company: "Analytical Engines",
      passwordHash: await hashPassword("portal-pass"),
      invitedById: owner.id,
    },
  });

  await prisma.deskCustomerInvite.deleteMany({ where: { email: "pending.preview@example.com" } });
  await prisma.deskCustomerInvite.create({
    data: {
      email: "pending.preview@example.com",
      name: "Grace Hopper",
      company: "Compiler Co",
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      invitedById: owner.id,
    },
  });

  await prisma.deskTicketComment.deleteMany({
    where: { ticket: { customerId: customer.id } },
  });
  await prisma.deskTicketAttachment.deleteMany({
    where: { ticket: { customerId: customer.id } },
  });
  await prisma.deskTicket.deleteMany({ where: { customerId: customer.id } });

  const ticket = await prisma.deskTicket.create({
    data: {
      reporterEmail: customer.email,
      summary: "Checkout button does nothing",
      websiteUrl: "https://shop.example.com",
      detailsHtml: "<p>Please restore checkout on the product page.</p>",
      detailsText: "Please restore checkout on the product page.",
      dueDate: new Date("2026-12-31T00:00:00.000Z"),
      urgency: "HIGH",
      status: "WAITING_FOR_CUSTOMER",
      source: "PORTAL",
      customerId: customer.id,
    },
  });
  await prisma.deskTicketAttachment.create({
    data: {
      ticketId: ticket.id,
      fileName: "checkout.png",
      mimeType: "image/png",
      sizeBytes: PNG_PREVIEW.byteLength,
      content: PNG_PREVIEW,
    },
  });
  await prisma.deskTicketComment.create({
    data: {
      ticketId: ticket.id,
      authorType: "STAFF",
      staffUserId: owner.id,
      body: "<p>We are looking into this now.</p>",
    },
  });
  await prisma.deskTicketComment.create({
    data: {
      ticketId: ticket.id,
      authorType: "CUSTOMER",
      customerId: customer.id,
      body: "<p>The button stays disabled after I add a card.</p>",
    },
  });

  return { customer, ticket };
}

async function shot(page, name) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.screenshot({ path: path.join(outDir, name), fullPage: false });
}

async function setTheme(page, theme) {
  await page.evaluate((next) => {
    document.documentElement.setAttribute("data-theme", next);
    document.documentElement.style.colorScheme = next;
    document.cookie = `ulixdesk_theme=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, theme);
  await page.waitForTimeout(50);
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const { ticket } = await seed();
  const cookie = await staffCookie();
  const browser = await chromium.launch();

  const staff = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await staff.addCookies([
    {
      name: SESSION_COOKIE,
      value: cookie,
      url: origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  const staffPage = await staff.newPage();
  await staffPage.goto(`${origin}/desk/customers`);
  await staffPage.getByRole("heading", { name: "Customers", exact: true, level: 1 }).waitFor();
  await staffPage.getByLabel("Name").fill("Katherine Johnson");
  await staffPage.getByLabel("Email").fill("katherine.preview@example.com");
  await staffPage.getByLabel("Company").fill("Orbital Math");
  await staffPage.getByRole("button", { name: "Create invite" }).click();
  await staffPage.getByRole("button", { name: "Copy invite link" }).waitFor();
  await staffPage.getByRole("heading", { name: "Customers", exact: true, level: 2 }).scrollIntoViewIfNeeded();
  await staffPage.getByText("Ada Lovelace").waitFor();
  await setTheme(staffPage, "dark");
  await shot(staffPage, "desk-customers-dark.png");
  await staffPage.getByRole("button", { name: "Light theme" }).click();
  await setTheme(staffPage, "light");
  await shot(staffPage, "desk-customers-light.png");
  await staff.close();

  const portal = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const portalPage = await portal.newPage();
  await portalPage.goto(`${origin}/portal/login`);
  await portalPage.getByLabel("Email").fill("ada.preview@example.com");
  await portalPage.getByLabel("Password").fill("portal-pass");
  await portalPage.getByRole("button", { name: "Sign in" }).click();
  await portalPage.getByRole("heading", { name: "My Tickets" }).waitFor();
  await setTheme(portalPage, "dark");
  await shot(portalPage, "portal-list-dark.png");
  await portalPage.getByRole("button", { name: "Light theme" }).click();
  await setTheme(portalPage, "light");
  await shot(portalPage, "portal-list-light.png");

  await portalPage.goto(`${origin}/portal/new`);
  await portalPage.getByRole("heading", { name: "Submit a request" }).waitFor();
  await setTheme(portalPage, "dark");
  await shot(portalPage, "portal-new-dark.png");
  await portalPage.getByRole("button", { name: "Light theme" }).click();
  await setTheme(portalPage, "light");
  await shot(portalPage, "portal-new-light.png");

  await portalPage.goto(`${origin}/portal/tickets/${ticket.id}`);
  await portalPage.getByRole("heading", { name: "Checkout button does nothing" }).waitFor();
  await portalPage.getByText("We are looking into this now.").waitFor();
  await portalPage.getByText("The button stays disabled after I add a card.").waitFor();
  await portalPage.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await setTheme(portalPage, "dark");
  await shot(portalPage, "portal-detail-dark.png");
  await setTheme(portalPage, "light");
  await portalPage.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await shot(portalPage, "portal-detail-light.png");

  await portal.close();
  await browser.close();
  await prisma.$disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
