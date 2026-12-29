import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createBoardTaskAction,
  transitionTaskAction,
  updateTaskDetailAction,
} from "@/app/boards/actions";
import {
  archiveBoardTask,
  createBoardTask,
  transitionBoardTask,
  updateBoardTask,
  type BoardTaskPatch,
} from "@/lib/boards";
import { prisma } from "@/lib/db";
import { DESK_ATTACHMENT_MAX_BYTES, DESK_ATTACHMENT_MAX_FILES } from "@/lib/desk-attachments";
import { createProject } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { signInAs, createTestUser } from "@/lib/test-actor";
import { setTestSessionToken } from "@/lib/test-hooks";
import { taskCopy } from "@/lib/task-copy";
import {
  addTaskAttachments,
  addTaskComment,
  deleteTaskAttachment,
  getTaskAttachment,
  getTaskDetail,
  listTaskComments,
} from "@/lib/task-detail";
import { createTodo } from "@/lib/todos";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

beforeEach(async () => {
  await resetTestDatabase();
  setTestSessionToken(null);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function seed() {
  const owner = await createTestUser("owner", "task-owner@ulix.test");
  const member = await createTestUser("member", "task-member@ulix.test");
  const other = await createTestUser("member", "task-other@ulix.test");
  const project = await createProject({ name: "Parity", description: null, clientId: null, billable: true });
  const created = await createBoardTask({ actor: member, projectId: project.id, title: "Ship it" });
  if (!created.ok) throw new Error(created.error);
  return { owner, member, other, project, taskId: created.task.id };
}

async function detail(actor: { id: string; role: string }, taskId: string) {
  const view = await getTaskDetail(actor, taskId);
  if (!view) throw new Error("Task detail missing.");
  return view;
}

function file(fileName: string, mimeType = "text/plain", content = "hello") {
  const buffer = Buffer.from(content);
  return { fileName, mimeType, sizeBytes: buffer.byteLength, content: buffer };
}

describe("task detail defaults", () => {
  it("records the creator as reporter and the board as source on new tasks", async () => {
    const { member, taskId } = await seed();
    const view = await detail(member, taskId);
    expect(view).toMatchObject({
      reporterId: member.id,
      source: "PROJECT_BOARD",
      dueDate: null,
      websiteUrl: null,
      boardStatus: "OPEN",
      comments: [],
      attachments: [],
    });
    expect(view.key).toBe(`TASK-${taskId.slice(-6).toUpperCase()}`);
    expect(view.createdAtLabel).toMatch(/^\d{2} \w{3,4} \d{4}, \d{2}:\d{2}:\d{2}$/);
  });

  it("shows older tasks with no reporter, source, or rich text", async () => {
    const { member, project } = await seed();
    const old = await prisma.todo.create({
      data: {
        projectId: project.id,
        title: "Legacy",
        description: "Line <one>\n\nLine two",
        createdById: member.id,
        createdAt: new Date("2026-01-01T20:00:00.000Z"),
      },
    });
    const view = await detail(member, old.id);
    expect(view.reporterId).toBeNull();
    expect(view.reporter).toBeNull();
    expect(view.source).toBeNull();
    expect(view.detailsHtml).toBe("<p>Line &lt;one&gt;</p><p>Line two</p>");
    // 20:00 UTC is 01:30 the next day in Asia/Colombo.
    expect(view.createdAtLabel).toBe("02 Jan 2026, 01:30:00");
  });

  it("tags the source of tasks made from the Planner and from project to-dos", async () => {
    const { project } = await seed();
    const signed = await signInAs("member", "planner-source@ulix.test");
    const planned = await createBoardTaskAction({ projectId: project.id, title: "From a card", fromPlanner: true });
    expect(planned.error).toBeNull();
    const todo = await createTodo({ projectId: project.id, title: "Quick to-do", actor: signed.user });
    if (!todo.ok) throw new Error(todo.error);
    const rows = await prisma.todo.findMany({ where: { reporterId: signed.user.id }, orderBy: { title: "asc" } });
    expect(rows.map((row) => [row.title, row.source])).toEqual([
      ["From a card", "PLANNER"],
      ["Quick to-do", "PROJECT_TODOS"],
    ]);
  });

  it("creates a task from rich text and keeps a sanitized HTML copy", async () => {
    const { project } = await seed();
    await signInAs("member", "planner-source@ulix.test");
    const created = await createBoardTaskAction({
      projectId: project.id,
      title: "Rich create",
      detailsHtml:
        '<p>Ship the <strong>brief</strong></p><ul><li>Draft copy</li></ul><script>alert(1)</script><img src=x onerror="alert(1)"><a href="javascript:alert(1)">bad</a>',
      dueDate: "2027-01-15",
    });
    expect(created.error).toBeNull();
    const stored = await prisma.todo.findFirstOrThrow({ where: { projectId: project.id, title: "Rich create" } });
    expect(stored.detailsHtml).toContain("<strong>brief</strong>");
    expect(stored.detailsHtml).toContain("<ul><li>Draft copy</li></ul>");
    expect(stored.detailsHtml).not.toContain("script");
    expect(stored.detailsHtml).not.toContain("onerror");
    expect(stored.detailsHtml).not.toContain("javascript:");
    expect(stored.description).toContain("Ship the brief");
    expect(stored.description).toContain("Draft copy");
    expect(stored.dueDate?.toISOString().slice(0, 10)).toBe("2027-01-15");
  });
});

describe("task detail updates", () => {
  it("saves due date, description, website, priority, and backlog without touching other fields", async () => {
    const { member, taskId } = await seed();
    const signed = await signInAs("member", "editor@ulix.test");
    expect(
      (await updateTaskDetailAction(taskId, { dueDate: "2027-02-14", priority: "URGENT" })).error,
    ).toBeNull();
    expect(
      (
        await updateTaskDetailAction(taskId, {
          detailsHtml: '<p>Fix the <strong>header</strong></p><script>alert("x")</script>',
          websiteUrl: "https://example.com/page",
        })
      ).error,
    ).toBeNull();
    expect((await updateTaskDetailAction(taskId, { inBacklog: true })).error).toBeNull();

    const view = await detail(signed.user, taskId);
    expect(view).toMatchObject({
      title: "Ship it",
      dueDate: "2027-02-14",
      priority: "URGENT",
      websiteUrl: "https://example.com/page",
      inBacklog: true,
      reporterId: member.id,
      source: "PROJECT_BOARD",
      description: "Fix the header",
    });
    expect(view.detailsHtml).toBe("<p>Fix the <strong>header</strong></p>");

    expect((await updateTaskDetailAction(taskId, { dueDate: null })).error).toBeNull();
    expect((await detail(member, taskId)).dueDate).toBeNull();
  });

  it("rejects impossible dates, unsafe links, and unknown values", async () => {
    const { member, taskId } = await seed();
    const update = (patch: BoardTaskPatch) => updateBoardTask({ ...patch, actor: member, id: taskId });
    expect(await update({ dueDate: "2027-02-31" })).toEqual({ ok: false, error: taskCopy.invalidDueDate });
    expect(await update({ websiteUrl: "javascript:alert(1)" })).toEqual({ ok: false, error: taskCopy.invalidWebsite });
    expect(await update({ source: "CARRIER_PIGEON" })).toEqual({ ok: false, error: taskCopy.invalidSource });
    expect(await update({ reporterId: "missing" })).toEqual({ ok: false, error: taskCopy.invalidReporter });
    expect((await update({ reporterEmail: "not-an-email" })).ok).toBe(false);
    expect(await detail(member, taskId)).toMatchObject({ dueDate: null, websiteUrl: null, source: "PROJECT_BOARD" });
  });

  it("keeps several assignees and can clear them all from the detail view", async () => {
    const { member, other, owner, taskId } = await seed();
    await signInAs("member", "assigner@ulix.test");
    expect((await updateTaskDetailAction(taskId, { assigneeIds: [member.id, other.id, owner.id] })).error).toBeNull();
    expect((await detail(member, taskId)).assignees.map((person) => person.id).sort()).toEqual(
      [member.id, other.id, owner.id].sort(),
    );

    await prisma.user.update({ where: { id: other.id }, data: { deactivatedAt: new Date() } });
    expect((await updateTaskDetailAction(taskId, { assigneeIds: [other.id] })).error).toBeNull();
    expect((await detail(member, taskId)).assignees.map((person) => person.id)).toEqual([other.id]);

    expect((await updateTaskDetailAction(taskId, { assigneeIds: [] })).error).toBeNull();
    expect((await detail(member, taskId)).assignees).toEqual([]);
  });

  it("sets the reporter to a teammate, a customer, an email address, or nobody", async () => {
    const { member, other, taskId } = await seed();
    const customer = await prisma.deskCustomer.create({
      data: { name: "Casey", email: "casey@client.test", company: "Client Co", passwordHash: "unused" },
    });
    const update = (patch: BoardTaskPatch) => updateBoardTask({ ...patch, actor: member, id: taskId });

    expect((await update({ reporterId: other.id })).ok).toBe(true);
    expect(await detail(member, taskId)).toMatchObject({ reporterId: other.id, reporterEmail: null, customer: null });

    expect((await update({ customerId: customer.id })).ok).toBe(true);
    expect(await detail(member, taskId)).toMatchObject({
      reporterId: null,
      reporterEmail: "casey@client.test",
      customer: { name: "Casey", company: "Client Co" },
    });

    expect((await update({ reporterEmail: "Someone@Elsewhere.test" })).ok).toBe(true);
    expect(await detail(member, taskId)).toMatchObject({ reporterEmail: "someone@elsewhere.test", customer: null });

    expect((await update({ reporterId: null })).ok).toBe(true);
    expect(await detail(member, taskId)).toMatchObject({ reporterId: null, reporterEmail: null, customer: null });
  });
});

describe("task workflow", () => {
  it("follows the Support Queue transitions and keeps the legacy status in step", async () => {
    const { member, taskId } = await seed();
    await signInAs("member", "mover@ulix.test");
    const stored = () => prisma.todo.findUniqueOrThrow({ where: { id: taskId } });

    for (const [to, legacy] of [
      ["IN_PROGRESS", "open"],
      ["AI_REVIEW", "open"],
      ["HUMAN_QA", "open"],
      ["COMPLETED", "done"],
      ["IN_PROGRESS", "open"],
      ["CANCELLED", "done"],
      ["OPEN", "open"],
    ] as const) {
      expect((await transitionTaskAction(taskId, to)).error, to).toBeNull();
      expect(await stored()).toMatchObject({ boardStatus: to, status: legacy });
    }

    expect((await transitionTaskAction(taskId, "HUMAN_QA")).error).toBe(taskCopy.transitionNotAllowed);
    expect((await transitionTaskAction(taskId, "NOPE")).error).not.toBeNull();
    expect(await stored()).toMatchObject({ boardStatus: "OPEN", status: "open" });
    expect((await transitionBoardTask({ actor: member, id: "missing", to: "IN_PROGRESS" })).ok).toBe(false);
  });
});

describe("task comments", () => {
  it("stores Internal Notes by default and Customer Comments separately", async () => {
    const { member, other, taskId } = await seed();
    const before = await detail(member, taskId);
    const note = await addTaskComment(member, taskId, "Check the logs & retry");
    const reply = await addTaskComment(other, taskId, "<p>We are on it</p><img src=x onerror=alert(1)>", "CUSTOMER");
    expect(note.ok && note.comment.visibility).toBe("INTERNAL");
    expect(reply.ok && reply.comment.visibility).toBe("CUSTOMER");

    const view = await detail(member, taskId);
    expect(view.comments.map((comment) => [comment.visibility, comment.authorName, comment.body])).toEqual([
      ["INTERNAL", "Member", "<p>Check the logs &amp; retry</p>"],
      ["CUSTOMER", "Member", "<p>We are on it</p>"],
    ]);
    expect(view.updatedAt >= before.updatedAt).toBe(true);
    const listed = await listTaskComments(member, taskId);
    expect(listed.ok && listed.comments).toHaveLength(2);
  });

  it("rejects empty bodies, other visibilities, and people without board access", async () => {
    const { member, taskId } = await seed();
    expect((await addTaskComment(member, taskId, "   ")).ok).toBe(false);
    expect((await addTaskComment(member, taskId, "Hello", "PUBLIC")).ok).toBe(false);
    const outsider = { id: member.id, role: "client" };
    expect(await addTaskComment(outsider, taskId, "Hello")).toMatchObject({ ok: false, status: 404 });
    expect(await listTaskComments(outsider, taskId)).toMatchObject({ ok: false, status: 404 });
    expect(await getTaskDetail(outsider, taskId)).toBeNull();
    expect(await prisma.todoComment.count()).toBe(0);
  });
});

describe("task attachments", () => {
  it("uploads, lists, downloads, and deletes files with Support Queue validation", async () => {
    const { member, other, owner, taskId } = await seed();
    const uploaded = await addTaskAttachments(member, taskId, [
      file("notes.txt"),
      file("..\\..\\etc/passwd.png", "image/png"),
    ]);
    expect(uploaded.ok).toBe(true);
    const view = await detail(member, taskId);
    expect(view.attachments.map((item) => [item.fileName, item.canDelete])).toEqual([
      ["notes.txt", true],
      ["passwd.png", true],
    ]);
    const [notes, image] = view.attachments;
    expect((await getTaskAttachment(other, taskId, notes.id))?.content.toString()).toBeTruthy();

    // Another member sees the file but may not delete someone else's upload.
    expect((await detail(other, taskId)).attachments.every((item) => !item.canDelete)).toBe(true);
    expect(await deleteTaskAttachment(other, taskId, notes.id)).toMatchObject({ ok: false, status: 403 });
    expect((await deleteTaskAttachment(member, taskId, notes.id)).ok).toBe(true);
    expect((await deleteTaskAttachment(owner, taskId, image.id)).ok).toBe(true);
    expect(await prisma.todoAttachment.count()).toBe(0);
  });

  it("only returns a file under its own task", async () => {
    const { member, project, taskId } = await seed();
    const second = await createBoardTask({ actor: member, projectId: project.id, title: "Second" });
    if (!second.ok) throw new Error(second.error);
    const uploaded = await addTaskAttachments(member, taskId, [file("private.txt")]);
    if (!uploaded.ok) throw new Error(uploaded.error);
    const id = uploaded.attachments[0].id;
    expect(await getTaskAttachment(member, second.task.id, id)).toBeNull();
    expect(await deleteTaskAttachment(member, second.task.id, id)).toMatchObject({ ok: false, status: 404 });
    expect(await getTaskAttachment({ id: member.id, role: "client" }, taskId, id)).toBeNull();
  });

  it("rejects disallowed types, oversize files, and more than ten files, saving nothing", async () => {
    const { member, taskId } = await seed();
    const html = await addTaskAttachments(member, taskId, [file("ok.txt"), file("page.html", "text/html")]);
    expect(html.ok).toBe(false);
    const big = await addTaskAttachments(member, taskId, [
      { ...file("big.txt"), sizeBytes: DESK_ATTACHMENT_MAX_BYTES + 1 },
    ]);
    expect(big.ok).toBe(false);
    const many = await addTaskAttachments(
      member,
      taskId,
      Array.from({ length: DESK_ATTACHMENT_MAX_FILES + 1 }, (_, index) => file(`f${index}.txt`)),
    );
    expect(many).toMatchObject({ ok: false, error: "A task can have at most 10 attachments." });
    expect(await prisma.todoAttachment.count()).toBe(0);
  });
});

describe("task detail access", () => {
  it("hides archived tasks and sends signed-out callers of actions to sign in", async () => {
    const { owner, member, taskId } = await seed();
    await expect(updateTaskDetailAction(taskId, { priority: "LOW" })).rejects.toThrow("NEXT_REDIRECT");
    await expect(transitionTaskAction(taskId, "IN_PROGRESS")).rejects.toThrow("NEXT_REDIRECT");
    expect((await detail(member, taskId)).priority).toBe("MEDIUM");
    expect((await archiveBoardTask(owner, taskId)).ok).toBe(true);
    expect(await getTaskDetail(member, taskId)).toBeNull();
    expect(await addTaskComment(member, taskId, "Late")).toMatchObject({ ok: false, status: 404 });
    expect(await addTaskAttachments(member, taskId, [file("late.txt")])).toMatchObject({ ok: false, status: 404 });
  });
});
