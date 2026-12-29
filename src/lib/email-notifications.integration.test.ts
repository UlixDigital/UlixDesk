import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { POST as createInviteRoute } from "@/app/api/desk/customers/invites/route";
import { POST as staffCommentRoute } from "@/app/api/desk/tickets/[id]/comments/route";
import { sendTestEmailAction, setEmailFlowAction } from "@/app/settings/email-actions";
import { createTeamMemberAction, resetPasswordAction, type TeamState } from "@/app/team/actions";
import { prisma } from "@/lib/db";
import { addCustomerDeskComment, addStaffDeskComment } from "@/lib/desk-comments";
import { emailCopy, EMAIL_FLOWS, linkEmailMessage, type EmailFlow } from "@/lib/email-copy";
import { notifyCustomerOfStaffComment } from "@/lib/email-notifications";
import { getEmailFlowSettings, setEmailFlowEnabled } from "@/lib/email-settings";
import { setInvoiceMailTransportForTests, type InvoiceMailMessage } from "@/lib/invoice-mail";
import { sendMail, smtpStatus } from "@/lib/mailer";
import { createPortalTicket } from "@/lib/portal-tickets";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { addTaskComment } from "@/lib/task-detail";
import { createTestUser, signInAs } from "@/lib/test-actor";
import { createTodo } from "@/lib/todos";

const SECRET = "app-pass-secret-9x";
const SMTP_ENV = {
  INVOICE_SMTP_HOST: "smtp.example.test",
  INVOICE_SMTP_PORT: "587",
  INVOICE_SMTP_USER: "mailer@ulix.test",
  INVOICE_SMTP_PASS: SECRET,
  INVOICE_SMTP_FROM: "support@ulix.test",
  INVOICE_SMTP_FROM_NAME: "Ulix Digital",
};
const ENV_KEYS = [...Object.keys(SMTP_ENV), "ULIXDESK_PUBLIC_ORIGIN", "PORTAL_PUBLIC_URL"];
const saved = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

let sent: InvoiceMailMessage[] = [];

function captureMail() {
  setInvoiceMailTransportForTests({
    async send(message) {
      sent.push(message);
    },
  });
}

/** Fails the way an SMTP server can: the error text quotes the login. */
function failMail() {
  setInvoiceMailTransportForTests({
    async send(message) {
      sent.push(message);
      throw Object.assign(new Error(`535 rejected ${SECRET}`), { code: "EAUTH", responseCode: 535 });
    },
  });
}

beforeEach(async () => {
  await resetTestDatabase();
  Object.assign(process.env, SMTP_ENV);
  process.env.ULIXDESK_PUBLIC_ORIGIN = "https://desk.ulix.test";
  delete process.env.PORTAL_PUBLIC_URL;
  sent = [];
  captureMail();
});

afterEach(() => {
  vi.restoreAllMocks();
  for (const [key, value] of saved) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

async function turnOff(flow: EmailFlow) {
  expect((await setEmailFlowEnabled({ role: "owner" }, flow, false)).ok).toBe(true);
}

async function portalCustomer(email = "customer@client.test") {
  return prisma.deskCustomer.create({
    data: { email, name: "Priya <b>Customer</b>", passwordHash: "unused" },
  });
}

async function portalTicket(customer: Awaited<ReturnType<typeof portalCustomer>>, summary = "Site is down") {
  const created = await createPortalTicket(customer, {
    summary,
    detailsHtml: "<p>The homepage shows an error.</p>",
    urgency: "HIGH",
  });
  if (!created.ok) throw new Error(created.error);
  return created.ticket;
}

async function invite(cookie: string, email: string) {
  const response = await createInviteRoute(
    new Request("http://127.0.0.1:3000/api/desk/customers/invites", {
      method: "POST",
      headers: {
        host: "127.0.0.1:3000",
        cookie: `${SESSION_COOKIE}=${cookie}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ name: "Nimal", email }),
    }),
  );
  return { status: response.status, body: await response.json() };
}

const teamStart: TeamState = {
  error: null,
  link: null,
  linkNote: null,
  emailNote: null,
  name: "",
  email: "",
  role: "member",
};

describe("Email Notifications settings", () => {
  it("starts with every flow on, and lets owners and admins turn each one off and on", async () => {
    expect(await getEmailFlowSettings()).toEqual({
      invoices: true,
      portalInvites: true,
      ticketUpdates: true,
      teamInvites: true,
    });
    for (const role of ["owner", "admin"] as const) {
      await signInAs(role, `${role}@ulix.test`);
      for (const flow of EMAIL_FLOWS) {
        expect(await setEmailFlowAction({ error: null }, form({ flow, enabled: "false" }))).toEqual({ error: null });
        expect((await getEmailFlowSettings())[flow]).toBe(false);
        expect(await setEmailFlowAction({ error: null }, form({ flow, enabled: "true" }))).toEqual({ error: null });
        expect((await getEmailFlowSettings())[flow]).toBe(true);
      }
    }
    expect(await setEmailFlowAction({ error: null }, form({ flow: "timeZone", enabled: "false" }))).toEqual({
      error: emailCopy.invalidFlow,
    });
  });

  it("refuses managers and members for both the switches and the test email", async () => {
    for (const role of ["manager", "member"] as const) {
      await signInAs(role, `${role}@ulix.test`);
      for (const flow of EMAIL_FLOWS) {
        expect(await setEmailFlowAction({ error: null }, form({ flow, enabled: "false" }))).toEqual({
          error: emailCopy.denied,
        });
      }
      expect(await sendTestEmailAction()).toEqual({ error: emailCopy.denied, notice: null });
    }
    expect(Object.values(await getEmailFlowSettings())).toEqual([true, true, true, true]);
    expect(sent).toEqual([]);
  });

  it("shows only the From address in the SMTP status", () => {
    expect(smtpStatus()).toEqual({ state: "configured", from: "support@ulix.test" });
    delete process.env.INVOICE_SMTP_PASS;
    expect(smtpStatus()).toEqual({ state: "missing" });
  });
});

describe("test email", () => {
  it("goes only to the signed-in user, ignores the switches, and allows one per 30 seconds", async () => {
    const { user } = await signInAs("admin", "me@ulix.test");
    for (const flow of EMAIL_FLOWS) await turnOff(flow);

    const first = await sendTestEmailAction();
    expect(first).toEqual({ error: null, notice: emailCopy.testSent(user.email) });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      from: '"Ulix Digital" <support@ulix.test>',
      to: ["me@ulix.test"],
      cc: [],
      subject: "UlixDesk test email",
    });
    expect(sent[0].html).toContain("Ulix Digital");
    expect(sent[0].text).toContain("(Asia/Colombo)");
    expect(JSON.stringify([first, sent])).not.toContain(SECRET);

    expect(await sendTestEmailAction()).toEqual({ error: emailCopy.testRateLimited, notice: null });
    expect(sent).toHaveLength(1);
  });

  it("reports a failure with the SMTP code and never the password", async () => {
    await signInAs("owner", "me@ulix.test");
    failMail();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await sendTestEmailAction();
    expect(result).toEqual({ error: emailCopy.testFailed("EAUTH 535"), notice: null });
    expect(JSON.stringify([result, log.mock.calls])).not.toContain(SECRET);
  });

  it("says so when SMTP is not set up", async () => {
    await signInAs("owner", "me@ulix.test");
    setInvoiceMailTransportForTests(null);
    delete process.env.INVOICE_SMTP_HOST;
    expect(await sendTestEmailAction()).toEqual({ error: emailCopy.testUnconfigured, notice: null });
  });
});

describe("customer portal invites", () => {
  it("emails the invite link and still returns it", async () => {
    const { cookie } = await signInAs("member", "staff@ulix.test");
    const { status, body } = await invite(cookie, "new@client.test");
    expect(status).toBe(201);
    expect(body.emailStatus).toBe("sent");
    expect(body.inviteUrl).toMatch(/^https:\/\/desk\.ulix\.test\/portal\/invite\//);
    expect(sent.map((message) => message.to)).toEqual([["new@client.test"]]);
    expect(sent[0].text).toContain(body.inviteUrl);
    expect(sent[0].html).toContain(`href="${body.inviteUrl}"`);
  });

  it("uses the portal URL when one is set", async () => {
    process.env.PORTAL_PUBLIC_URL = "https://support.ulix.test/";
    const { cookie } = await signInAs("member", "staff@ulix.test");
    const { body } = await invite(cookie, "new@client.test");
    expect(body.inviteUrl).toMatch(/^https:\/\/support\.ulix\.test\/portal\/invite\//);
    expect(sent[0].text).toContain(body.inviteUrl);
  });

  it("creates the invite without email while the flow is paused", async () => {
    await turnOff("portalInvites");
    const { cookie } = await signInAs("member", "staff@ulix.test");
    const { status, body } = await invite(cookie, "new@client.test");
    expect(status).toBe(201);
    expect(body.emailStatus).toBe("paused");
    expect(body.inviteUrl).toContain("/portal/invite/");
    expect(sent).toEqual([]);
  });

  it("creates the invite when SMTP is missing or sending fails", async () => {
    const { cookie } = await signInAs("member", "staff@ulix.test");
    setInvoiceMailTransportForTests(null);
    const unconfigured = await invite(cookie, "one@client.test");
    expect([unconfigured.status, unconfigured.body.emailStatus]).toEqual([201, "unconfigured"]);

    failMail();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failed = await invite(cookie, "two@client.test");
    expect([failed.status, failed.body.emailStatus]).toEqual([201, "failed"]);
    expect(await prisma.deskCustomerInvite.count()).toBe(2);
    expect(JSON.stringify([failed.body, log.mock.calls])).not.toContain(SECRET);
  });
});

describe("team invites and password resets", () => {
  it("emails the set-password link for a new member and for a reset", async () => {
    await signInAs("owner", "owner@ulix.test");
    const created = await createTeamMemberAction(
      teamStart,
      form({ name: "Sam", email: "sam@ulix.test", role: "member" }),
    );
    expect(created.emailNote).toBe(linkEmailMessage("sent", "sam@ulix.test"));
    expect(sent[0]).toMatchObject({ to: ["sam@ulix.test"], subject: "Set your UlixDesk password" });
    expect(sent[0].text).toContain(created.link);

    const sam = await prisma.user.findUniqueOrThrow({ where: { email: "sam@ulix.test" } });
    const reset = await resetPasswordAction(teamStart, form({ userId: sam.id }));
    expect(reset.emailNote).toBe(linkEmailMessage("sent", "sam@ulix.test"));
    expect(sent[1]).toMatchObject({ to: ["sam@ulix.test"], subject: "Reset your UlixDesk password" });
    expect(sent[1].text).toContain(reset.link);
  });

  it("keeps the copy link and sends nothing while paused", async () => {
    await turnOff("teamInvites");
    await signInAs("owner", "owner@ulix.test");
    const created = await createTeamMemberAction(
      teamStart,
      form({ name: "Sam", email: "sam@ulix.test", role: "member" }),
    );
    expect(created.link).toContain("/set-password?token=");
    expect(created.emailNote).toBe(linkEmailMessage("paused", "sam@ulix.test"));
    const sam = await prisma.user.findUniqueOrThrow({ where: { email: "sam@ulix.test" } });
    const reset = await resetPasswordAction(teamStart, form({ userId: sam.id }));
    expect(reset.link).toContain("/set-password?token=");
    expect(reset.emailNote).toBe(linkEmailMessage("paused", "sam@ulix.test"));
    expect(sent).toEqual([]);
  });

  it("still adds the member when sending fails, and does not email a deactivated account", async () => {
    await signInAs("owner", "owner@ulix.test");
    failMail();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const created = await createTeamMemberAction(
      teamStart,
      form({ name: "Sam", email: "sam@ulix.test", role: "member" }),
    );
    expect(created.error).toBeNull();
    expect(created.link).toContain("/set-password?token=");
    expect(created.emailNote).toBe(linkEmailMessage("failed", "sam@ulix.test"));

    captureMail();
    sent = [];
    const sam = await prisma.user.update({
      where: { email: "sam@ulix.test" },
      data: { deactivatedAt: new Date() },
    });
    const reset = await resetPasswordAction(teamStart, form({ userId: sam.id }));
    expect(reset.emailNote).toBe(linkEmailMessage("skipped", "sam@ulix.test"));
    expect(sent).toEqual([]);
  });
});

describe("support ticket and Customer Comment updates", () => {
  it("tells the support inbox about a new unassigned ticket, with escaped text", async () => {
    const ticket = await portalTicket(await portalCustomer(), "Broken <script>alert(1)</script>\r\nBcc: x@evil.test");
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual(["support@ulix.test"]);
    expect(sent[0].subject).toContain("New support request");
    expect(sent[0].subject).not.toMatch(/[\r\n]/);
    expect(sent[0].html).not.toContain("<script>");
    expect(sent[0].html).not.toContain("<b>Customer</b>");
    expect(sent[0].html).toContain("&lt;script&gt;");
    expect(sent[0].text).toContain(`https://desk.ulix.test/desk/${ticket.id}`);
  });

  it("emails the customer about a Customer Comment and the assignee about a reply", async () => {
    const staff = await createTestUser("member", "assignee@ulix.test");
    const customer = await portalCustomer();
    const ticket = await portalTicket(customer);
    await prisma.deskTicket.update({ where: { id: ticket.id }, data: { assigneeId: staff.id } });
    sent = [];

    expect((await addStaffDeskComment(ticket.id, staff.id, "We fixed it.", "PUBLIC")).ok).toBe(true);
    expect(sent.map((message) => message.to)).toEqual([["customer@client.test"]]);
    expect(sent[0].text).toContain("We fixed it.");
    expect(sent[0].text).toContain(`https://desk.ulix.test/portal/tickets/${ticket.id}`);

    expect((await addCustomerDeskComment(ticket.id, customer.id, "Still broken for me.")).ok).toBe(true);
    expect(sent[1].to).toEqual(["assignee@ulix.test"]);
    expect(sent[1].subject).toContain("Customer reply");
    expect(sent[1].text).toContain("Still broken for me.");

    await prisma.user.update({ where: { id: staff.id }, data: { deactivatedAt: new Date() } });
    await addCustomerDeskComment(ticket.id, customer.id, "Any update?");
    expect(sent[2].to).toEqual(["support@ulix.test"]);
  });

  it("builds staff links from configuration only", async () => {
    delete process.env.ULIXDESK_PUBLIC_ORIGIN;
    const ticket = await portalTicket(await portalCustomer());
    expect(sent).toHaveLength(1);
    expect(sent[0].text).not.toContain(`/desk/${ticket.id}`);
  });

  it("does not email a deactivated customer", async () => {
    const staff = await createTestUser("member", "staff@ulix.test");
    const customer = await portalCustomer();
    const ticket = await portalTicket(customer);
    await prisma.deskCustomer.update({ where: { id: customer.id }, data: { active: false } });
    sent = [];
    await addStaffDeskComment(ticket.id, staff.id, "Closing this.", "PUBLIC");
    expect(sent).toEqual([]);
  });

  it("saves tickets and comments without email while paused", async () => {
    await turnOff("ticketUpdates");
    const staff = await createTestUser("member", "staff@ulix.test");
    const customer = await portalCustomer();
    const ticket = await portalTicket(customer);
    expect((await addStaffDeskComment(ticket.id, staff.id, "Reply", "PUBLIC")).ok).toBe(true);
    expect((await addCustomerDeskComment(ticket.id, customer.id, "Thanks")).ok).toBe(true);
    expect(await prisma.deskTicketComment.count()).toBe(2);
    expect(sent).toEqual([]);
  });

  it("saves tickets and comments when sending fails", async () => {
    failMail();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const staff = await createTestUser("member", "staff@ulix.test");
    const customer = await portalCustomer();
    const ticket = await portalTicket(customer);
    expect((await addStaffDeskComment(ticket.id, staff.id, "Reply", "PUBLIC")).ok).toBe(true);
    expect((await addCustomerDeskComment(ticket.id, customer.id, "Thanks")).ok).toBe(true);
    expect(await prisma.deskTicketComment.count()).toBe(2);
    expect(sent).toHaveLength(3);
    expect(log).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(log.mock.calls)).not.toContain(SECRET);
  });
});

describe("Internal Notes never leave", () => {
  it("sends nothing for an Internal Note on a ticket, even when called directly", async () => {
    const { user, cookie } = await signInAs("owner", "owner@ulix.test");
    const ticket = await portalTicket(await portalCustomer());
    sent = [];

    const viaLibrary = await addStaffDeskComment(ticket.id, user.id, "PRIVATE margin note", "INTERNAL");
    expect(viaLibrary.ok).toBe(true);
    const viaRoute = await staffCommentRoute(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          cookie: `${SESSION_COOKIE}=${cookie}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ body: "PRIVATE second note", visibility: "INTERNAL" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(viaRoute.status).toBe(201);

    for (const note of await prisma.deskTicketComment.findMany({ where: { visibility: "INTERNAL" } })) {
      expect(await notifyCustomerOfStaffComment(note.id)).toBe("skipped");
    }
    expect((await getEmailFlowSettings()).ticketUpdates).toBe(true);
    expect(sent).toEqual([]);
  });

  it("sends nothing for any project task comment", async () => {
    const owner = await createTestUser("owner", "owner@ulix.test");
    const client = await prisma.client.create({
      data: { name: "Acme", emails: { create: [{ email: "billing@acme.test", position: 0 }] } },
    });
    const project = await prisma.project.create({ data: { name: "Site", clientId: client.id } });
    const customer = await portalCustomer();
    const task = await createTodo({ actor: owner, projectId: project.id, title: "Fix header" });
    if (!task.ok) throw new Error(task.error);
    await prisma.todo.update({ where: { id: task.todo.id }, data: { customerId: customer.id } });

    for (const visibility of ["INTERNAL", "CUSTOMER", undefined]) {
      expect((await addTaskComment(owner, task.todo.id, "PRIVATE task note", visibility)).ok).toBe(true);
    }
    expect(await prisma.todoComment.count()).toBe(3);
    expect(sent).toEqual([]);
  });
});

describe("sendMail", () => {
  it("refuses an address list", async () => {
    const content = { subject: "s", text: "t", html: "<p>t</p>" };
    expect(await sendMail("a@ulix.test,b@evil.test", content)).toEqual({ outcome: "failed", code: null });
    expect(sent).toEqual([]);
  });
});
