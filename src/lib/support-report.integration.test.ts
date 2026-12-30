import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as exportReport } from "@/app/desk/reports/export/route";
import { prisma } from "@/lib/db";
import { createDeskTicket, updateDeskTicket } from "@/lib/desk";
import { addCustomerDeskComment, addStaffDeskComment } from "@/lib/desk-comments";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { loadSupportReport } from "@/lib/support-report";
import { parseSupportReportFilters } from "@/lib/support-report-query";
import { createTestUser, signInAs } from "@/lib/test-actor";
import { setTestSessionToken } from "@/lib/test-hooks";
import type { UserRole } from "@/lib/users-validation";

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const load = (query = "") => loadSupportReport(parseSupportReportFilters(new URLSearchParams(query)));

const ticketRow = (id: string) => prisma.deskTicket.findUniqueOrThrow({ where: { id } });

async function newTicket(summary = "Checkout is broken", extra: Record<string, unknown> = {}) {
  const actor =
    (await prisma.user.findFirst({ where: { role: "owner" } })) ??
    (await createTestUser("owner", "report-owner@ulix.test"));
  const result = await createDeskTicket(actor, { reporterEmail: "client@ulix.test", summary, ...extra });
  if (!result.ok) throw new Error(result.error);
  return { actor, id: result.ticket.id };
}

async function move(id: string, ...statuses: string[]) {
  for (const status of statuses) {
    const result = await updateDeskTicket(id, { status });
    if (!result.ok) throw new Error(result.error);
  }
}

describe("support SLA fields on live tickets", () => {
  it("starts empty and records only the first public staff reply", async () => {
    const customer = await prisma.deskCustomer.create({
      data: { email: "client@ulix.test", name: "Client", passwordHash: "unused" },
    });
    const { actor, id } = await newTicket("Help", { customerId: customer.id });
    expect(await ticketRow(id)).toMatchObject({
      firstRespondedAt: null,
      resolvedAt: null,
      reopenedCount: 0,
      reopenedAt: null,
    });

    await addStaffDeskComment(id, actor.id, "<p>Checking the logs</p>", "INTERNAL");
    await addCustomerDeskComment(id, customer.id, "<p>Any news?</p>");
    expect((await ticketRow(id)).firstRespondedAt).toBeNull();

    const reply = await addStaffDeskComment(id, actor.id, "<p>We are on it</p>", "PUBLIC");
    if (!reply.ok) throw new Error(reply.error);
    const first = (await ticketRow(id)).firstRespondedAt;
    expect(first?.toISOString()).toBe(new Date(reply.comment.createdAt).toISOString());

    await addStaffDeskComment(id, actor.id, "<p>Fixed</p>", "PUBLIC");
    expect((await ticketRow(id)).firstRespondedAt).toEqual(first);
  });

  it("stamps resolution, clears it on reopen, and counts every reopen", async () => {
    const { id } = await newTicket();
    await move(id, "IN_PROGRESS", "AI_REVIEW", "HUMAN_QA");
    expect((await ticketRow(id)).resolvedAt).toBeNull();

    await move(id, "COMPLETED");
    const completed = await ticketRow(id);
    expect(completed.resolvedAt).not.toBeNull();
    expect(completed.reopenedCount).toBe(0);

    await move(id, "IN_PROGRESS");
    const reopened = await ticketRow(id);
    expect(reopened).toMatchObject({ resolvedAt: null, reopenedCount: 1 });
    expect(reopened.reopenedAt).not.toBeNull();

    await move(id, "AI_REVIEW", "HUMAN_QA", "COMPLETED");
    expect(await ticketRow(id)).toMatchObject({ reopenedCount: 1 });
    expect((await ticketRow(id)).resolvedAt!.getTime()).toBeGreaterThanOrEqual(reopened.reopenedAt!.getTime());

    await move(id, "IN_PROGRESS");
    expect(await ticketRow(id)).toMatchObject({ resolvedAt: null, reopenedCount: 2 });
  });

  it("leaves the SLA fields alone when other fields change", async () => {
    const { id } = await newTicket();
    await updateDeskTicket(id, { summary: "Renamed", urgency: "HIGH" });
    expect(await ticketRow(id)).toMatchObject({ resolvedAt: null, reopenedCount: 0, reopenedAt: null });
  });
});

describe("support report data", () => {
  it("counts Support Queue tickets only, never project to-dos or Planner cards", async () => {
    const { actor, id } = await newTicket("Real support ticket");
    const project = await prisma.project.create({ data: { name: "Website" } });
    await prisma.todo.create({ data: { projectId: project.id, title: "Board task only", status: "done", createdById: actor.id } });
    const board = await prisma.plannerBoard.create({ data: { title: "Board", createdById: actor.id } });
    const list = await prisma.plannerList.create({ data: { boardId: board.id, title: "List", position: 0 } });
    await prisma.plannerCard.create({
      data: { listId: list.id, title: "Planner card only", position: 0, createdById: actor.id, completed: true },
    });

    const { report, tickets } = await load("range=all");
    expect(tickets.map((ticket) => ticket.id)).toEqual([id]);
    expect(report.volume.value).toBe(1);
    expect(report.age.open).toBe(1);
    expect(report.flow).toMatchObject({ totalOpened: 1, totalResolved: 0 });
    expect(report.pending.map((row) => row.summary)).toEqual(["Real support ticket"]);
  });

  it("filters by assignee and customer, and ignores ids it does not know", async () => {
    const member = await createTestUser("member");
    const customer = await prisma.deskCustomer.create({
      data: { email: "lanka@ulix.test", name: "Dinuka", company: "Lanka Freight", passwordHash: "unused" },
    });
    await newTicket("Assigned", { assigneeId: member.id });
    await newTicket("From the portal", { customerId: customer.id, reporterEmail: customer.email });

    expect((await load(`assignee=${member.id}`)).report.volume.value).toBe(1);
    expect((await load("assignee=unassigned")).report.volume.value).toBe(1);
    expect((await load(`customer=${customer.id}`)).report.volume.value).toBe(1);
    expect((await load("customer=none")).report.volume.value).toBe(1);
    const unknown = await load("assignee=nobody&customer=nothing");
    expect(unknown.filters).toMatchObject({ assigneeId: "", customerId: "" });
    expect(unknown.report.volume.value).toBe(2);
    expect(unknown.customers).toEqual([{ id: customer.id, label: "Dinuka · Lanka Freight" }]);
  });
});

const exportRequest = (query = "") => new Request(`http://127.0.0.1:3000/desk/reports/export${query}`);

describe("support report CSV export", () => {
  it("redirects a signed-out request to sign in", async () => {
    setTestSessionToken(null);
    await expect(exportReport(exportRequest())).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
  });

  it("refuses members", async () => {
    await newTicket("Secret subject");
    await signInAs("member");
    const response = await exportReport(exportRequest());
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("Secret subject");
  });

  it.each<UserRole>(["owner", "admin", "manager"])("downloads for a %s", async (role) => {
    await signInAs(role);
    const response = await exportReport(exportRequest("?range=7d"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toMatch(/attachment; filename="support-report-7d-.*\.csv"/);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("neutralises spreadsheet formulas and applies the filters", async () => {
    const member = await createTestUser("member");
    await newTicket('=HYPERLINK("http://evil.example","x")', { assigneeId: member.id });
    await newTicket("+1 to this", { assigneeId: member.id });
    await newTicket("@mention in subject", { assigneeId: member.id });
    await newTicket("Somebody else's ticket");
    await signInAs("owner", "csv-owner@ulix.test");

    const csv = await (await exportReport(exportRequest(`?assignee=${member.id}`))).text();
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"",""x"")"`);
    expect(csv).toContain("'+1 to this");
    expect(csv).toContain("'@mention in subject");
    expect(csv).not.toMatch(/(^|,)"?[=+@]/m);
    expect(csv).not.toContain("Somebody else's ticket");
    expect(csv).toContain("Ticket Volume,3\r\n");
    expect(csv).toContain("First-response SLA (< 4h),Resolution SLA (< 24h)");
    expect(csv).not.toMatch(/NaN|Infinity|undefined/);
  });
});
