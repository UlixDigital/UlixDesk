import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { updateMyDeskStatusAction } from "@/app/my-desk/actions";
import { BOARD_STATUSES } from "@/lib/board-workflow";
import { getBoardWorkspace } from "@/lib/boards";
import { prisma } from "@/lib/db";
import { listDeskTickets, updateDeskTicket } from "@/lib/desk";
import { listMyDeskItems, updateMyDeskStatus } from "@/lib/my-desk";
import { myDeskCopy } from "@/lib/my-desk-copy";
import { createProject } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { createTestUser, signInAs } from "@/lib/test-actor";

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function project(name: string, clientName?: string) {
  const client = clientName ? await prisma.client.create({ data: { name: clientName } }) : null;
  return createProject({ name, description: null, clientId: client?.id ?? null, billable: true });
}

async function task(input: {
  projectId: string;
  title: string;
  createdById: string;
  assigneeIds: string[];
  boardStatus?: string;
  inBacklog?: boolean;
  priority?: string;
  updatedAt?: Date;
  archivedAt?: Date;
}) {
  const { assigneeIds, ...data } = input;
  const done = data.boardStatus === "COMPLETED" || data.boardStatus === "CANCELLED";
  return prisma.todo.create({
    data: {
      ...data,
      status: done ? "done" : "open",
      assignees: { create: assigneeIds.map((userId) => ({ userId })) },
    },
  });
}

function ticket(summary: string, assigneeId: string | null, status: (typeof BOARD_STATUSES)[number] = "OPEN") {
  return prisma.deskTicket.create({
    data: { summary, reporterEmail: "reporter@ulix.test", assigneeId, status },
  });
}

async function titles(userId: string) {
  return (await listMyDeskItems(userId)).map((item) => item.title).sort();
}

describe("personal Desk query", () => {
  it("returns only the active work assigned to that person", async () => {
    const me = await createTestUser("member", "desk-me@ulix.test");
    const other = await createTestUser("member", "desk-other@ulix.test");
    const owner = await createTestUser("owner", "desk-owner@ulix.test");
    const website = await project("Website", "Northwind");
    const mobile = await project("Mobile");
    const retired = await project("Retired");
    await prisma.project.update({ where: { id: retired.id }, data: { archivedAt: new Date() } });

    await task({ projectId: website.id, title: "Mine on website", createdById: owner.id, assigneeIds: [me.id] });
    await task({ projectId: mobile.id, title: "Shared on mobile", createdById: owner.id, assigneeIds: [me.id, other.id] });
    await task({ projectId: website.id, title: "Theirs", createdById: owner.id, assigneeIds: [other.id] });
    await task({ projectId: website.id, title: "I only created it", createdById: me.id, assigneeIds: [other.id] });
    await task({ projectId: website.id, title: "Nobody", createdById: me.id, assigneeIds: [] });
    await task({ projectId: retired.id, title: "Archived project", createdById: me.id, assigneeIds: [me.id] });
    await task({
      projectId: website.id,
      title: "Archived task",
      createdById: me.id,
      assigneeIds: [me.id],
      archivedAt: new Date(),
    });
    await ticket("My ticket", me.id);
    await ticket("Their ticket", other.id);
    await ticket("Unassigned ticket", null);

    expect(await titles(me.id)).toEqual(["Mine on website", "My ticket", "Shared on mobile"]);
    expect(await titles(other.id)).toEqual(["I only created it", "Shared on mobile", "Their ticket", "Theirs"]);
    // Owners see their own work here, not the whole workspace.
    expect(await titles(owner.id)).toEqual([]);
    expect(await listMyDeskItems("")).toEqual([]);
  });

  it("leaves out Completed and Cancelled tasks and tickets", async () => {
    const me = await createTestUser("member", "desk-terminal@ulix.test");
    const work = await project("Launch");
    for (const status of BOARD_STATUSES) {
      await task({ projectId: work.id, title: `task ${status}`, createdById: me.id, assigneeIds: [me.id], boardStatus: status });
      await ticket(`ticket ${status}`, me.id, status);
    }

    const items = await listMyDeskItems(me.id);
    const active = BOARD_STATUSES.filter((status) => status !== "COMPLETED" && status !== "CANCELLED");
    for (const kind of ["task", "ticket"] as const) {
      expect(items.filter((item) => item.kind === kind).map((item) => item.status).sort()).toEqual([...active].sort());
    }
  });

  it("carries project, client, priority, backlog, and tracked time, newest first", async () => {
    const me = await createTestUser("member", "desk-detail@ulix.test");
    const website = await project("Website", "Northwind");
    const parked = await task({
      projectId: website.id,
      title: "Parked",
      createdById: me.id,
      assigneeIds: [me.id],
      inBacklog: true,
      priority: "LOW",
      updatedAt: new Date("2026-12-20T00:00:00.000Z"),
    });
    const timed = await task({
      projectId: website.id,
      title: "Timed",
      createdById: me.id,
      assigneeIds: [me.id],
      priority: "URGENT",
      updatedAt: new Date("2026-12-28T00:00:00.000Z"),
    });
    await prisma.timeEntry.create({
      data: {
        projectId: website.id,
        todoId: timed.id,
        userId: me.id,
        startedAt: new Date("2026-12-28T03:00:00.000Z"),
        endedAt: new Date("2026-12-28T04:30:00.000Z"),
        billable: true,
        source: "manual",
      },
    });

    const items = await listMyDeskItems(me.id);
    expect(items.map((item) => item.id)).toEqual([timed.id, parked.id]);
    expect(items[0]).toEqual({
      kind: "task",
      id: timed.id,
      title: "Timed",
      projectId: website.id,
      projectName: "Website",
      clientName: "Northwind",
      status: "OPEN",
      priority: "URGENT",
      inBacklog: false,
      trackedMs: 90 * 60 * 1000,
    });
    expect(items[1]).toMatchObject({ inBacklog: true, priority: "LOW", trackedMs: 0 });
  });
});

describe("personal Desk status changes", () => {
  it("syncs boardStatus and legacy status, and finished tasks stay on the Project board", async () => {
    const { user } = await signInAs("member", "desk-task@ulix.test");
    const work = await project("Website");
    const row = await task({ projectId: work.id, title: "Ship it", createdById: user.id, assigneeIds: [user.id] });

    for (const status of BOARD_STATUSES) {
      expect(await updateMyDeskStatusAction({ kind: "task", id: row.id, status }), status).toEqual({ error: null });
      const stored = await prisma.todo.findUniqueOrThrow({ where: { id: row.id } });
      const done = status === "COMPLETED" || status === "CANCELLED";
      expect([stored.boardStatus, stored.status]).toEqual([status, done ? "done" : "open"]);
      expect(await titles(user.id)).toEqual(done ? [] : ["Ship it"]);
    }

    await updateMyDeskStatusAction({ kind: "task", id: row.id, status: "COMPLETED" });
    const board = await getBoardWorkspace(work.id);
    expect(board?.tasks).toMatchObject([{ id: row.id, boardStatus: "COMPLETED", status: "done" }]);
  });

  it("applies the Support Queue workflow and keeps finished tickets in the queue", async () => {
    const { user } = await signInAs("member", "desk-ticket@ulix.test");
    const row = await ticket("Checkout broken", user.id);
    const change = (status: string) => updateMyDeskStatusAction({ kind: "ticket", id: row.id, status });
    const stored = async () => (await prisma.deskTicket.findUniqueOrThrow({ where: { id: row.id } })).status;

    expect(await change("COMPLETED")).toEqual({ error: "That status change is not allowed." });
    expect(await stored()).toBe("OPEN");

    for (const status of ["IN_PROGRESS", "AI_REVIEW", "HUMAN_QA", "COMPLETED"]) {
      expect(await change(status), status).toEqual({ error: null });
      expect(await stored()).toBe(status);
    }
    expect(await titles(user.id)).toEqual([]);
    expect(await listDeskTickets({ status: "COMPLETED" })).toMatchObject([{ id: row.id, status: "COMPLETED" }]);
  });

  it("refuses work that is not assigned to the signed-in person", async () => {
    const assignee = await createTestUser("member", "desk-assignee@ulix.test");
    const work = await project("Private work");
    const theirTask = await task({
      projectId: work.id,
      title: "Theirs",
      createdById: assignee.id,
      assigneeIds: [assignee.id],
    });
    const theirTicket = await ticket("Their ticket", assignee.id);
    const freeTicket = await ticket("Free ticket", null);

    // Owner included: the Desk is for your own work, whatever your role.
    for (const role of ["member", "owner"] as const) {
      await signInAs(role, `desk-intruder-${role}@ulix.test`);
      for (const [kind, id] of [
        ["task", theirTask.id],
        ["ticket", theirTicket.id],
        ["ticket", freeTicket.id],
        ["task", "missing"],
        ["ticket", "missing"],
      ] as const) {
        expect(await updateMyDeskStatusAction({ kind, id, status: "CANCELLED" }), `${role} ${kind} ${id}`).toEqual({
          error: myDeskCopy.notOnDesk,
        });
      }
    }

    expect((await prisma.todo.findUniqueOrThrow({ where: { id: theirTask.id } })).boardStatus).toBe("OPEN");
    expect((await prisma.deskTicket.findMany()).map((row) => row.status)).toEqual(["OPEN", "OPEN"]);
  });

  it("refuses malformed input", async () => {
    const { user } = await signInAs("member", "desk-input@ulix.test");
    const work = await project("Website");
    const row = await task({ projectId: work.id, title: "Keep", createdById: user.id, assigneeIds: [user.id] });
    const base = { userId: user.id, kind: "task", id: row.id, status: "CANCELLED" };

    expect(await updateMyDeskStatus({ ...base, status: "DONE" })).toEqual({ ok: false, error: myDeskCopy.invalidStatus });
    expect(await updateMyDeskStatus({ ...base, kind: "project" })).toEqual({ ok: false, error: myDeskCopy.notOnDesk });
    expect(await updateMyDeskStatus({ ...base, id: { not: "" } })).toEqual({ ok: false, error: myDeskCopy.notOnDesk });
    expect(await updateMyDeskStatus({ ...base, userId: "" })).toEqual({ ok: false, error: myDeskCopy.notOnDesk });
    expect((await prisma.todo.findUniqueOrThrow({ where: { id: row.id } })).boardStatus).toBe("OPEN");
  });

  it("does not write a ticket that was reassigned", async () => {
    const before = await createTestUser("member", "desk-before@ulix.test");
    const after = await createTestUser("member", "desk-after@ulix.test");
    const row = await ticket("Handed over", after.id);

    const result = await updateDeskTicket(row.id, { status: "IN_PROGRESS" }, { assigneeId: before.id });

    expect(result).toMatchObject({ ok: false, status: 404 });
    expect((await prisma.deskTicket.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("OPEN");
  });
});
