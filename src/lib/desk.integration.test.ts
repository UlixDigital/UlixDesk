import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as listTickets, POST as createTicket } from "@/app/api/desk/tickets/route";
import { GET as getTicket, PATCH as patchTicket } from "@/app/api/desk/tickets/[id]/route";
import { POST as uploadAttachment } from "@/app/api/desk/tickets/[id]/attachments/route";
import { GET as downloadAttachment } from "@/app/api/desk/tickets/[id]/attachments/[attachmentId]/route";
import { prisma } from "@/lib/db";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { signInAs } from "@/lib/test-actor";

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function headers(cookie?: string, json = false) {
  const result = new Headers({ host: "127.0.0.1:3000" });
  if (cookie) result.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  if (json) result.set("content-type", "application/json");
  return result;
}

describe("desk ticket API", () => {
  it("returns 401 when signed out", async () => {
    const response = await listTickets(
      new Request("http://127.0.0.1:3000/api/desk/tickets", { headers: headers() }),
    );
    expect(response.status).toBe(401);
  });

  it("lets every active role create, list, transition, and attach files", async () => {
    const member = await signInAs("member", "desk-member@ulix.test");
    const created = await createTicket(
      new Request("http://127.0.0.1:3000/api/desk/tickets", {
        method: "POST",
        headers: headers(member.cookie, true),
        body: JSON.stringify({
          reporterEmail: "client@ulix.test",
          summary: "Homepage form is broken",
          websiteUrl: "https://example.com",
          detailsHtml: "<p>Please <strong>fix</strong> the form.</p><script>alert(1)</script>",
          dueDate: "2026-12-31",
          urgency: "HIGH",
        }),
      }),
    );
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.ticket.key).toMatch(/^DESK-\d+$/);
    expect(createdBody.ticket.status).toBe("OPEN");

    const listed = await listTickets(
      new Request("http://127.0.0.1:3000/api/desk/tickets?search=DESK-", {
        headers: headers(member.cookie),
      }),
    );
    expect(listed.status).toBe(200);
    const listBody = await listed.json();
    expect(listBody.tickets).toHaveLength(1);

    const detail = await getTicket(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${createdBody.ticket.key}`, {
        headers: headers(member.cookie),
      }),
      { params: Promise.resolve({ id: createdBody.ticket.key }) },
    );
    const detailBody = await detail.json();
    expect(detailBody.ticket.detailsHtml).toContain("<strong>fix</strong>");
    expect(detailBody.ticket.detailsHtml).not.toContain("script");

    const invalid = await patchTicket(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${createdBody.ticket.id}`, {
        method: "PATCH",
        headers: headers(member.cookie, true),
        body: JSON.stringify({ status: "COMPLETED" }),
      }),
      { params: Promise.resolve({ id: createdBody.ticket.id }) },
    );
    expect(invalid.status).toBe(400);

    const started = await patchTicket(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${createdBody.ticket.id}`, {
        method: "PATCH",
        headers: headers(member.cookie, true),
        body: JSON.stringify({ status: "IN_PROGRESS", assigneeId: member.user.id }),
      }),
      { params: Promise.resolve({ id: createdBody.ticket.id }) },
    );
    expect(started.status).toBe(200);

    const form = new FormData();
    form.append("attachment", new File([Buffer.from("hello desk")], "notes.txt", { type: "text/plain" }));
    const uploaded = await uploadAttachment(
      new Request(`http://127.0.0.1:3000/api/desk/tickets/${createdBody.ticket.id}/attachments`, {
        method: "POST",
        headers: headers(member.cookie),
        body: form,
      }),
      { params: Promise.resolve({ id: createdBody.ticket.id }) },
    );
    expect(uploaded.status).toBe(201);
    const uploadBody = await uploaded.json();
    const download = await downloadAttachment(
      new Request(
        `http://127.0.0.1:3000/api/desk/tickets/${createdBody.ticket.id}/attachments/${uploadBody.attachments[0].id}`,
        { headers: headers(member.cookie) },
      ),
      { params: Promise.resolve({ id: createdBody.ticket.id, attachmentId: uploadBody.attachments[0].id }) },
    );
    expect(download.status).toBe(200);
    expect(download.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(download.headers.get("Content-Disposition")).toContain("attachment");
    expect(await download.text()).toBe("hello desk");
  });

  it("defaults to Open, keeps Human QA exclusive, and reopens closed tickets", async () => {
    const member = await signInAs("member", "desk-flow@ulix.test");
    const ticket = await prisma.deskTicket.create({
      data: { reporterEmail: "client@ulix.test", summary: "Workflow walk" },
    });
    expect(ticket.status).toBe("OPEN");

    async function move(status: string) {
      const response = await patchTicket(
        new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}`, {
          method: "PATCH",
          headers: headers(member.cookie, true),
          body: JSON.stringify({ status }),
        }),
        { params: Promise.resolve({ id: ticket.id }) },
      );
      return response.status;
    }

    for (const status of ["IN_PROGRESS", "AI_REVIEW", "HUMAN_QA", "COMPLETED"]) {
      expect(await move(status), status).toBe(200);
    }
    expect(await move("CHANGES_REQUIRED")).toBe(400);
    expect(await move("CANCELLED")).toBe(400);
    for (const status of ["IN_PROGRESS", "CANCELLED", "OPEN"]) {
      expect(await move(status), status).toBe(200);
    }
  });

  it("applies only one of Completed and Changes Required when both arrive together", async () => {
    const member = await signInAs("member", "desk-race@ulix.test");
    for (let round = 0; round < 5; round += 1) {
      const ticket = await prisma.deskTicket.create({
        data: { reporterEmail: "client@ulix.test", summary: `QA race ${round}`, status: "HUMAN_QA" },
      });
      const responses = await Promise.all(
        ["COMPLETED", "CHANGES_REQUIRED"].map((status) =>
          patchTicket(
            new Request(`http://127.0.0.1:3000/api/desk/tickets/${ticket.id}`, {
              method: "PATCH",
              headers: headers(member.cookie, true),
              body: JSON.stringify({ status }),
            }),
            { params: Promise.resolve({ id: ticket.id }) },
          ),
        ),
      );
      const codes = responses.map((response) => response.status);
      expect(codes.filter((code) => code === 200)).toHaveLength(1);
      expect([400, 409]).toContain(codes.find((code) => code !== 200));
      const winner = codes[0] === 200 ? "COMPLETED" : "CHANGES_REQUIRED";
      expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: ticket.id } })).status).toBe(winner);
    }
  });
});
