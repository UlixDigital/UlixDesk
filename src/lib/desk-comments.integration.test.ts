import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST as createTicket } from "@/app/api/desk/tickets/route";
import { POST as staffComment } from "@/app/api/desk/tickets/[id]/comments/route";
import { POST as createInvite } from "@/app/api/desk/customers/invites/route";
import { POST as acceptInvite } from "@/app/api/portal/invites/[token]/accept/route";
import { GET as getPortalTicket } from "@/app/api/portal/tickets/[id]/route";
import { POST as createPortalTicket } from "@/app/api/portal/tickets/route";
import { POST as customerComment } from "@/app/api/portal/tickets/[id]/comments/route";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { hashPortalToken, PORTAL_SESSION_COOKIE } from "@/lib/portal-session";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { signInAs } from "@/lib/test-actor";

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function headers(cookie?: string, json = false, cookieName = SESSION_COOKIE) {
  const result = new Headers({ host: "127.0.0.1:3000" });
  if (cookie) result.set("cookie", `${cookieName}=${cookie}`);
  if (json) result.set("content-type", "application/json");
  return result;
}

function portalCookieFrom(response: Response) {
  const raw = response.headers.get("set-cookie") ?? "";
  const match = raw.match(new RegExp(`${PORTAL_SESSION_COOKIE}=([^;]+)`));
  return match?.[1] ? decodeURIComponent(match[1]) : "";
}

async function inviteAndAccept(staffCookie: string, email: string, name: string) {
  const invited = await createInvite(
    new Request("http://127.0.0.1:3000/api/desk/customers/invites", {
      method: "POST",
      headers: headers(staffCookie, true),
      body: JSON.stringify({ name, email, company: "Acme" }),
    }),
  );
  expect(invited.status).toBe(201);
  const body = await invited.json();
  const token = String(body.inviteUrl).split("/").pop() ?? "";
  const stored = await prisma.deskCustomerInvite.findUniqueOrThrow({
    where: { tokenHash: hashPortalToken(token) },
  });
  expect(stored.email).toBe(email);
  const accepted = await acceptInvite(
    new Request(`http://127.0.0.1:3000/api/portal/invites/${token}/accept`, {
      method: "POST",
      headers: headers(undefined, true),
      body: JSON.stringify({ password: "portal-pass", confirmPassword: "portal-pass" }),
    }),
    { params: Promise.resolve({ token }) },
  );
  expect(accepted.status).toBe(201);
  return { cookie: portalCookieFrom(accepted), customer: (await accepted.json()).customer };
}

describe("desk comment visibility and customer reporter", () => {
  it("creates INTERNAL and PUBLIC staff comments", async () => {
    const staff = await signInAs("member", "notes-staff@ulix.test");
    const created = await createTicket(
      new Request("http://127.0.0.1:3000/api/desk/tickets", {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ reporterEmail: "client@ulix.test", summary: "Needs notes" }),
      }),
    );
    expect(created.status).toBe(201);
    const ticket = (await created.json()).ticket;

    const internal = await staffComment(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ body: "Team only", visibility: "INTERNAL" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(internal.status).toBe(201);
    expect((await internal.json()).comment.visibility).toBe("INTERNAL");

    const open = await staffComment(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ body: "Customer can see this", visibility: "PUBLIC" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(open.status).toBe(201);
    expect((await open.json()).comment.visibility).toBe("PUBLIC");

    const stored = await prisma.deskTicketComment.findMany({
      where: { ticketId: ticket.id },
      orderBy: { createdAt: "asc" },
    });
    expect(stored.map((row) => row.visibility)).toEqual(["INTERNAL", "PUBLIC"]);
  });

  it("never returns INTERNAL comments from the portal ticket API", async () => {
    const staff = await signInAs("member", "iso-notes@ulix.test");
    const customer = await inviteAndAccept(staff.cookie, "notes@example.com", "Notes Customer");
    const created = await createPortalTicket(
      new Request("http://127.0.0.1:3000/api/portal/tickets", {
        method: "POST",
        headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({ summary: "Portal isolation" }),
      }),
    );
    const ticket = (await created.json()).ticket;

    await staffComment(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ body: "Secret internal note", visibility: "INTERNAL" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    await staffComment(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ body: "Public staff reply", visibility: "PUBLIC" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    await customerComment(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({ body: "Customer follow-up" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );

    const view = await getPortalTicket(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}`, {
        headers: headers(customer.cookie, false, PORTAL_SESSION_COOKIE),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(view.status).toBe(200);
    const payload = await view.json();
    const bodies = payload.ticket.comments.map((comment: { body: string }) => comment.body).join("\n");
    expect(bodies).toContain("Public staff reply");
    expect(bodies).toContain("Customer follow-up");
    expect(bodies).not.toContain("Secret internal note");
    expect(payload.ticket.comments.every((comment: { visibility?: string }) => comment.visibility !== "INTERNAL")).toBe(
      true,
    );
    expect(JSON.stringify(payload)).not.toContain("Secret internal note");
    expect(JSON.stringify(payload)).not.toContain("INTERNAL");
  });

  it("saves portal comments as PUBLIC and still marks Customer Responded", async () => {
    const staff = await signInAs("member", "portal-comment@ulix.test");
    const customer = await inviteAndAccept(staff.cookie, "reply@example.com", "Reply Customer");
    const created = await createPortalTicket(
      new Request("http://127.0.0.1:3000/api/portal/tickets", {
        method: "POST",
        headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({ summary: "Need a reply" }),
      }),
    );
    const ticket = (await created.json()).ticket;
    await prisma.deskTicket.update({
      where: { id: ticket.id },
      data: { status: "WAITING_FOR_CUSTOMER" },
    });

    const rejected = await customerComment(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({ body: "Trying to hide this", visibility: "INTERNAL" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(rejected.status).toBe(400);

    const reply = await customerComment(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({ body: "Here is the extra detail", visibility: "PUBLIC" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(reply.status).toBe(201);
    expect((await reply.json()).comment.visibility).toBe("PUBLIC");

    const stored = await prisma.deskTicketComment.findFirstOrThrow({ where: { ticketId: ticket.id } });
    expect(stored.visibility).toBe("PUBLIC");
    expect(stored.authorType).toBe("CUSTOMER");
    expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticket.id } })).status).toBe("CUSTOMER_RESPONDED");
  });

  it("links a customer reporter by explicit selection and by email", async () => {
    const staff = await signInAs("member", "reporter-staff@ulix.test");
    const customer = await inviteAndAccept(staff.cookie, "ada.reporter@example.com", "Ada Reporter");

    const selected = await createTicket(
      new Request("http://127.0.0.1:3000/api/desk/tickets", {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({
          customerId: customer.customer.id,
          reporterEmail: "ada.reporter@example.com",
          summary: "Picked from the customer list",
        }),
      }),
    );
    expect(selected.status).toBe(201);
    const selectedTicket = (await selected.json()).ticket;
    expect(selectedTicket.customer?.id).toBe(customer.customer.id);
    expect(selectedTicket.customer?.name).toBe("Ada Reporter");
    expect(
      (await prisma.deskTicket.findUniqueOrThrow({ where: { id: selectedTicket.id } })).customerId,
    ).toBe(customer.customer.id);

    const matched = await createTicket(
      new Request("http://127.0.0.1:3000/api/desk/tickets", {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({
          reporterEmail: "Ada.Reporter@Example.com",
          summary: "Matched by email",
        }),
      }),
    );
    expect(matched.status).toBe(201);
    const matchedTicket = (await matched.json()).ticket;
    expect(matchedTicket.customer?.id).toBe(customer.customer.id);
    expect(
      (await prisma.deskTicket.findUniqueOrThrow({ where: { id: matchedTicket.id } })).customerId,
    ).toBe(customer.customer.id);

    const manual = await createTicket(
      new Request("http://127.0.0.1:3000/api/desk/tickets", {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({
          reporterEmail: "not-invited@example.com",
          summary: "Manual email only",
        }),
      }),
    );
    expect(manual.status).toBe(201);
    const manualTicket = (await manual.json()).ticket;
    expect(manualTicket.customer).toBeNull();
    expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: manualTicket.id } })).customerId).toBeNull();
  });

  it("does not treat ILIKE wildcards as customer email matches", async () => {
    const staff = await signInAs("member", "wildcard-staff@ulix.test");
    const dotted = await prisma.deskCustomer.create({
      data: {
        email: "customer.a@example.test",
        name: "Customer Dot",
        passwordHash: await hashPassword("portal-pass"),
      },
    });

    for (const reporterEmail of ["customer_a@example.test", "customer%a@example.test"]) {
      const created = await createTicket(
        new Request("http://127.0.0.1:3000/api/desk/tickets", {
          method: "POST",
          headers: headers(staff.cookie, true),
          body: JSON.stringify({ reporterEmail, summary: `Wildcard ${reporterEmail}` }),
        }),
      );
      expect(created.status, reporterEmail).toBe(201);
      const ticket = (await created.json()).ticket;
      expect(ticket.customer, reporterEmail).toBeNull();
      expect(
        (await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticket.id } })).customerId,
        reporterEmail,
      ).toBeNull();
    }

    const exact = await createTicket(
      new Request("http://127.0.0.1:3000/api/desk/tickets", {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({
          reporterEmail: "Customer.A@Example.Test",
          summary: "Exact case-insensitive match",
        }),
      }),
    );
    expect(exact.status).toBe(201);
    const exactTicket = (await exact.json()).ticket;
    expect(exactTicket.customer?.id).toBe(dotted.id);
  });

  it("does not auto-link an inactive customer by email", async () => {
    const staff = await signInAs("member", "inactive-staff@ulix.test");
    await prisma.deskCustomer.create({
      data: {
        email: "inactive.reporter@example.test",
        name: "Inactive Reporter",
        passwordHash: await hashPassword("portal-pass"),
        active: false,
      },
    });

    const created = await createTicket(
      new Request("http://127.0.0.1:3000/api/desk/tickets", {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({
          reporterEmail: "Inactive.Reporter@Example.Test",
          summary: "Inactive customer stays unlinked",
        }),
      }),
    );
    expect(created.status).toBe(201);
    const ticket = (await created.json()).ticket;
    expect(ticket.customer).toBeNull();
    expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticket.id } })).customerId).toBeNull();
  });
});
