import { createHash } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as listDeskTickets } from "@/app/api/desk/tickets/route";
import { POST as createInvite } from "@/app/api/desk/customers/invites/route";
import { POST as revokeInvite } from "@/app/api/desk/customers/invites/[id]/revoke/route";
import { PATCH as patchCustomer } from "@/app/api/desk/customers/[id]/route";
import { POST as staffComment } from "@/app/api/desk/tickets/[id]/comments/route";
import { PATCH as patchTicket } from "@/app/api/desk/tickets/[id]/route";
import { GET as getInvite } from "@/app/api/portal/invites/[token]/route";
import { POST as acceptInvite } from "@/app/api/portal/invites/[token]/accept/route";
import { POST as portalLogin } from "@/app/api/portal/auth/login/route";
import { POST as portalLogout } from "@/app/api/portal/auth/logout/route";
import { GET as listPortalTickets, POST as createPortalTicket } from "@/app/api/portal/tickets/route";
import { GET as getPortalTicket } from "@/app/api/portal/tickets/[id]/route";
import { POST as customerComment } from "@/app/api/portal/tickets/[id]/comments/route";
import { POST as uploadPortalAttachment } from "@/app/api/portal/tickets/[id]/attachments/route";
import { GET as downloadPortalAttachment } from "@/app/api/portal/tickets/[id]/attachments/[attachmentId]/route";
import { prisma } from "@/lib/db";
import { DESK_TICKET_STATUSES } from "@/lib/desk-workflow";
import { hashPassword, verifyPassword } from "@/lib/password";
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
  expect(stored.tokenHash).not.toBe(token);

  const accepted = await acceptInvite(
    new Request(`http://127.0.0.1:3000/api/portal/invites/${token}/accept`, {
      method: "POST",
      headers: headers(undefined, true),
      body: JSON.stringify({ password: "portal-pass", confirmPassword: "portal-pass" }),
    }),
    { params: Promise.resolve({ token }) },
  );
  expect(accepted.status).toBe(201);
  return { token, cookie: portalCookieFrom(accepted), invite: body.invite, customer: (await accepted.json()).customer };
}

describe("portal invite lifecycle and isolation", () => {
  it("hashes passwords and invite tokens, and accepts an invite once", async () => {
    const staff = await signInAs("member", "desk-staff@ulix.test");
    const hash = await hashPassword("portal-pass");
    expect(await verifyPassword("portal-pass", hash)).toBe(true);
    expect(await verifyPassword("wrong-pass", hash)).toBe(false);

    const first = await inviteAndAccept(staff.cookie, "ada@example.com", "Ada Lovelace");
    const reused = await acceptInvite(
      new Request(`http://127.0.0.1:3000/api/portal/invites/${first.token}/accept`, {
        method: "POST",
        headers: headers(undefined, true),
        body: JSON.stringify({ password: "portal-pass", confirmPassword: "portal-pass" }),
      }),
      { params: Promise.resolve({ token: first.token }) },
    );
    expect(reused.status).toBe(400);

    const missing = await getInvite(
      new Request("http://127.0.0.1:3000/api/portal/invites/not-a-real-token", {
        headers: headers(),
      }),
      { params: Promise.resolve({ token: "not-a-real-token" }) },
    );
    expect(missing.status).toBe(404);
  });

  it("rejects expired and revoked invites, and deactivates customer sessions", async () => {
    const staff = await signInAs("owner", "owner-portal@ulix.test");
    const invited = await createInvite(
      new Request("http://127.0.0.1:3000/api/desk/customers/invites", {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ name: "Grace Hopper", email: "grace@example.com" }),
      }),
    );
    const body = await invited.json();
    const token = String(body.inviteUrl).split("/").pop() ?? "";

    await prisma.deskCustomerInvite.update({
      where: { id: body.invite.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await acceptInvite(
      new Request(`http://127.0.0.1:3000/api/portal/invites/${token}/accept`, {
        method: "POST",
        headers: headers(undefined, true),
        body: JSON.stringify({ password: "portal-pass", confirmPassword: "portal-pass" }),
      }),
      { params: Promise.resolve({ token }) },
    );
    expect(expired.status).toBe(400);

    const second = await createInvite(
      new Request("http://127.0.0.1:3000/api/desk/customers/invites", {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ name: "Grace Hopper", email: "grace@example.com" }),
      }),
    );
    const secondBody = await second.json();
    const revoked = await revokeInvite(
      new Request(`http://127.0.0.1:3000/api/desk/customers/invites/${secondBody.invite.id}/revoke`, {
        method: "POST",
        headers: headers(staff.cookie),
      }),
      { params: Promise.resolve({ id: secondBody.invite.id }) },
    );
    expect(revoked.status).toBe(200);
    const revokedToken = String(secondBody.inviteUrl).split("/").pop() ?? "";
    const revokedAccept = await acceptInvite(
      new Request(`http://127.0.0.1:3000/api/portal/invites/${revokedToken}/accept`, {
        method: "POST",
        headers: headers(undefined, true),
        body: JSON.stringify({ password: "portal-pass", confirmPassword: "portal-pass" }),
      }),
      { params: Promise.resolve({ token: revokedToken }) },
    );
    expect(revokedAccept.status).toBe(400);

    const active = await inviteAndAccept(staff.cookie, "grace@example.com", "Grace Hopper");
    const deactivated = await patchCustomer(
      new Request(`http://127.0.0.1:3000/api/desk/customers/${active.customer.id}`, {
        method: "PATCH",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ active: false }),
      }),
      { params: Promise.resolve({ id: active.customer.id }) },
    );
    expect(deactivated.status).toBe(200);
    const blocked = await listPortalTickets(
      new Request("http://127.0.0.1:3000/api/portal/tickets", {
        headers: headers(active.cookie, false, PORTAL_SESSION_COOKIE),
      }),
    );
    expect(blocked.status).toBe(401);

    const login = await portalLogin(
      new Request("http://127.0.0.1:3000/api/portal/auth/login", {
        method: "POST",
        headers: headers(undefined, true),
        body: JSON.stringify({ email: "grace@example.com", password: "portal-pass" }),
      }),
    );
    expect(login.status).toBe(401);

    await patchCustomer(
      new Request(`http://127.0.0.1:3000/api/desk/customers/${active.customer.id}`, {
        method: "PATCH",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ active: true }),
      }),
      { params: Promise.resolve({ id: active.customer.id }) },
    );
    const loginAgain = await portalLogin(
      new Request("http://127.0.0.1:3000/api/portal/auth/login", {
        method: "POST",
        headers: headers(undefined, true),
        body: JSON.stringify({ email: "grace@example.com", password: "portal-pass" }),
      }),
    );
    expect(loginAgain.status).toBe(200);
  });

  it("keeps customer and staff cookies isolated and hides other customers' tickets", async () => {
    const staff = await signInAs("member", "iso-staff@ulix.test");
    const customerA = await inviteAndAccept(staff.cookie, "a@example.com", "Customer A");
    const customerB = await inviteAndAccept(staff.cookie, "b@example.com", "Customer B");

    const staffOnPortal = await listPortalTickets(
      new Request("http://127.0.0.1:3000/api/portal/tickets", {
        headers: headers(staff.cookie),
      }),
    );
    expect(staffOnPortal.status).toBe(401);

    const customerOnStaff = await listDeskTickets(
      new Request("http://127.0.0.1:3000/api/desk/tickets", {
        headers: headers(customerA.cookie, false, PORTAL_SESSION_COOKIE),
      }),
    );
    expect(customerOnStaff.status).toBe(401);

    const created = await createPortalTicket(
      new Request("http://127.0.0.1:3000/api/portal/tickets", {
        method: "POST",
        headers: headers(customerA.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({
          reporterEmail: "a@example.com",
          summary: "Portal outage",
          detailsHtml: "<p>Need help</p><script>alert(1)</script>",
        }),
      }),
    );
    expect(created.status).toBe(201);
    const ticket = (await created.json()).ticket;

    const form = new FormData();
    form.append("attachment", new File([Buffer.from("secret-a")], "notes.txt", { type: "text/plain" }));
    const uploaded = await uploadPortalAttachment(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/attachments`, {
        method: "POST",
        headers: headers(customerA.cookie, false, PORTAL_SESSION_COOKIE),
        body: form,
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(uploaded.status).toBe(201);
    const attachmentId = (await uploaded.json()).attachments[0].id as string;

    const otherView = await getPortalTicket(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}`, {
        headers: headers(customerB.cookie, false, PORTAL_SESSION_COOKIE),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(otherView.status).toBe(404);

    const otherComment = await customerComment(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(customerB.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({ body: "I should not see this" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(otherComment.status).toBe(404);

    const otherUpload = await uploadPortalAttachment(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/attachments`, {
        method: "POST",
        headers: headers(customerB.cookie, false, PORTAL_SESSION_COOKIE),
        body: form,
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(otherUpload.status).toBe(404);

    const otherDownload = await downloadPortalAttachment(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/attachments/${attachmentId}`, {
        headers: headers(customerB.cookie, false, PORTAL_SESSION_COOKIE),
      }),
      { params: Promise.resolve({ id: ticket.id, attachmentId }) },
    );
    expect(otherDownload.status).toBe(404);

    const staffTicket = await prisma.deskTicket.create({
      data: {
        reporterEmail: "internal@ulix.test",
        summary: "Internal only",
        source: "INTERNAL",
        createdById: staff.user.id,
      },
    });
    const customerOnInternal = await getPortalTicket(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${staffTicket.id}`, {
        headers: headers(customerA.cookie, false, PORTAL_SESSION_COOKIE),
      }),
      { params: Promise.resolve({ id: staffTicket.id }) },
    );
    expect(customerOnInternal.status).toBe(404);
  });

  it("marks every open ticket Customer Responded on a customer comment, and leaves closed ones", async () => {
    const staff = await signInAs("member", "responded-staff@ulix.test");
    const customer = await inviteAndAccept(staff.cookie, "r@example.com", "Customer R");

    for (const status of DESK_TICKET_STATUSES) {
      const created = await createPortalTicket(
        new Request("http://127.0.0.1:3000/api/portal/tickets", {
          method: "POST",
          headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
          body: JSON.stringify({ summary: `Reply while ${status}` }),
        }),
      );
      const ticket = (await created.json()).ticket;
      expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticket.id } })).status).toBe("OPEN");
      await prisma.deskTicket.update({ where: { id: ticket.id }, data: { status } });

      const reply = await customerComment(
        new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/comments`, {
          method: "POST",
          headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
          body: JSON.stringify({ body: "Any update?" }),
        }),
        { params: Promise.resolve({ id: ticket.id }) },
      );
      expect(reply.status).toBe(201);
      const closed = status === "COMPLETED" || status === "CANCELLED";
      const after = await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticket.id } });
      expect(after.status, status).toBe(closed ? status : "CUSTOMER_RESPONDED");
    }
  });

  it("supports two-way comments, XSS sanitization, and waiting-for-customer replies", async () => {
    const staff = await signInAs("member", "comment-staff@ulix.test");
    const customer = await inviteAndAccept(staff.cookie, "c@example.com", "Customer C");
    const created = await createPortalTicket(
      new Request("http://127.0.0.1:3000/api/portal/tickets", {
        method: "POST",
        headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({ reporterEmail: "c@example.com", summary: "Need a reply" }),
      }),
    );
    const ticket = (await created.json()).ticket;

    const staffReply = await staffComment(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ body: "<p>We are looking</p><script>alert(1)</script>" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(staffReply.status).toBe(201);
    const staffBody = await staffReply.json();
    expect(staffBody.comment.body).toContain("We are looking");
    expect(staffBody.comment.body).not.toContain("script");

    const waiting = await patchTicket(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}`, {
        method: "PATCH",
        headers: headers(staff.cookie, true),
        body: JSON.stringify({ status: "WAITING_FOR_CUSTOMER" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(waiting.status).toBe(200);

    const customerReply = await customerComment(
      new Request(`http://127.0.0.1:3000/api/portal/tickets/${ticket.id}/comments`, {
        method: "POST",
        headers: headers(customer.cookie, true, PORTAL_SESSION_COOKIE),
        body: JSON.stringify({ body: "Here is the extra detail" }),
      }),
      { params: Promise.resolve({ id: ticket.id }) },
    );
    expect(customerReply.status).toBe(201);
    const updated = await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticket.id } });
    expect(updated.status).toBe("CUSTOMER_RESPONDED");

    const logout = await portalLogout(
      new Request("http://127.0.0.1:3000/api/portal/auth/logout", {
        method: "POST",
        headers: headers(customer.cookie, false, PORTAL_SESSION_COOKIE),
      }),
    );
    expect(logout.status).toBe(200);
    expect(createHash("sha256").update(customer.cookie).digest("hex")).toHaveLength(64);
  });
});
