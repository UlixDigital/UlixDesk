import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { BOARD_STATUSES, sortBoardListTasks } from "@/lib/board-workflow";
import {
  createBoardTask,
  getBoardWorkspace,
  listBoardDirectory,
  moveBoardTaskToBacklog,
  moveBoardTaskToBoard,
  updateBoardTask,
} from "@/lib/boards";
import { prisma } from "@/lib/db";
import { createProject } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { createTestUser } from "@/lib/test-actor";
import { createTodo, setTodoStatus } from "@/lib/todos";

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("project board tasks", () => {
  it("backfills and syncs boardStatus with legacy Todo.status", async () => {
    const owner = await createTestUser("owner", "board-owner@ulix.test");
    const project = await createProject({ name: "Website", description: null, clientId: null, billable: true });
    const created = await createTodo({ actor: owner, projectId: project.id, title: "Legacy open" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect((await prisma.todo.findUniqueOrThrow({ where: { id: created.todo.id } })).boardStatus).toBe("OPEN");

    const done = await setTodoStatus({ actor: owner, id: created.todo.id, status: "done" });
    expect(done.ok).toBe(true);
    const afterDone = await prisma.todo.findUniqueOrThrow({ where: { id: created.todo.id } });
    expect(afterDone.status).toBe("done");
    expect(afterDone.boardStatus).toBe("COMPLETED");

    const reopened = await setTodoStatus({ actor: owner, id: created.todo.id, status: "open" });
    expect(reopened.ok).toBe(true);
    const afterOpen = await prisma.todo.findUniqueOrThrow({ where: { id: created.todo.id } });
    expect(afterOpen.status).toBe("open");
    expect(afterOpen.boardStatus).toBe("OPEN");
  });

  it("persists all ten Desk statuses and keeps Completed and Cancelled at the bottom", async () => {
    const owner = await createTestUser("owner", "board-status@ulix.test");
    const project = await createProject({ name: "Launch", description: null, clientId: null, billable: true });
    for (const status of BOARD_STATUSES) {
      const created = await createBoardTask({
        actor: owner,
        projectId: project.id,
        title: status,
        boardStatus: status,
      });
      expect(created.ok, status).toBe(true);
      if (!created.ok) return;
      expect(created.task.boardStatus).toBe(status);
      expect(created.task.status).toBe(status === "COMPLETED" || status === "CANCELLED" ? "done" : "open");
    }
    const workspace = await getBoardWorkspace(project.id);
    expect(workspace).not.toBeNull();
    const sorted = sortBoardListTasks(workspace!.tasks.filter((task) => !task.inBacklog));
    const firstTerminal = sorted.findIndex((task) => task.boardStatus === "COMPLETED" || task.boardStatus === "CANCELLED");
    expect(firstTerminal).toBeGreaterThan(0);
    expect(sorted.slice(firstTerminal).every((task) => task.boardStatus === "COMPLETED" || task.boardStatus === "CANCELLED")).toBe(
      true,
    );
    expect(sorted.slice(0, firstTerminal).every((task) => task.boardStatus !== "COMPLETED" && task.boardStatus !== "CANCELLED")).toBe(
      true,
    );
  });

  it("moves tasks between Backlog and Board", async () => {
    const member = await createTestUser("member", "board-member@ulix.test");
    const project = await createProject({ name: "Backlog work", description: null, clientId: null, billable: true });
    const created = await createBoardTask({
      actor: member,
      projectId: project.id,
      title: "Park this",
      inBacklog: true,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.task.inBacklog).toBe(true);

    const moved = await moveBoardTaskToBoard(member, created.task.id);
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.task.inBacklog).toBe(false);
    expect(moved.task.boardStatus).toBe("OPEN");
    expect(moved.task.status).toBe("open");

    const back = await moveBoardTaskToBacklog(member, created.task.id);
    expect(back.ok).toBe(true);
    if (!back.ok) return;
    expect(back.task.inBacklog).toBe(true);

    const directory = await listBoardDirectory();
    expect(directory.find((row) => row.id === project.id)?.backlogCount).toBe(1);
  });

  it("lets a member update status and assignees on a project board", async () => {
    const member = await createTestUser("member", "board-assign@ulix.test");
    const other = await createTestUser("member", "board-other@ulix.test");
    const project = await createProject({ name: "Shared", description: null, clientId: null, billable: true });
    const created = await createBoardTask({
      actor: member,
      projectId: project.id,
      title: "Assign me",
      assigneeIds: [member.id],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const updated = await updateBoardTask({
      actor: other,
      id: created.task.id,
      boardStatus: "IN_PROGRESS",
      priority: "HIGH",
      assigneeIds: [member.id, other.id],
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.task.boardStatus).toBe("IN_PROGRESS");
    expect(updated.task.priority).toBe("HIGH");
    expect(updated.task.assignees.map((person) => person.id).sort()).toEqual([member.id, other.id].sort());
  });

  it("saves an optional due date when a board task is created", async () => {
    const owner = await createTestUser("owner", "board-due@ulix.test");
    const project = await createProject({ name: "Due dates", description: null, clientId: null, billable: true });
    const created = await createBoardTask({
      actor: owner,
      projectId: project.id,
      title: "Ship the brief",
      dueDate: "2027-01-15",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.task.dueDate).toBe("2027-01-15");
    expect((await prisma.todo.findUniqueOrThrow({ where: { id: created.task.id } })).dueDate?.toISOString()).toBe(
      "2027-01-15T00:00:00.000Z",
    );

    const blank = await createBoardTask({
      actor: owner,
      projectId: project.id,
      title: "No due date",
      dueDate: "",
    });
    expect(blank.ok).toBe(true);
    if (!blank.ok) return;
    expect(blank.task.dueDate).toBeNull();

    const invalid = await createBoardTask({
      actor: owner,
      projectId: project.id,
      title: "Bad date",
      dueDate: "2027-02-31",
    });
    expect(invalid.ok).toBe(false);
  });

  it("sanitizes rich-text descriptions and stores HTML plus a plain-text summary", async () => {
    const owner = await createTestUser("owner", "board-richtext@ulix.test");
    const project = await createProject({ name: "Rich text", description: null, clientId: null, billable: true });
    const created = await createBoardTask({
      actor: owner,
      projectId: project.id,
      title: "Formatted brief",
      detailsHtml: [
        "<p>Ship the <strong>brief</strong></p>",
        "<ul><li>Draft copy</li><li>Review links</li></ul>",
        '<p><a href="https://example.com/brief">Open brief</a></p>',
        "<script>alert(1)</script>",
        '<img src=x onerror="alert(1)">',
        '<a href="javascript:alert(1)">bad</a>',
        '<a href="https://example.com/safe" onclick="alert(1)">safe</a>',
      ].join(""),
      dueDate: "2027-01-15",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.task.description).toContain("Ship the brief");
    expect(created.task.description).toContain("Draft copy");
    expect(created.task.description).not.toContain("<strong>");
    expect(created.task.dueDate).toBe("2027-01-15");

    const stored = await prisma.todo.findUniqueOrThrow({ where: { id: created.task.id } });
    expect(stored.detailsHtml).toContain("<strong>brief</strong>");
    expect(stored.detailsHtml).toContain("<ul><li>Draft copy</li><li>Review links</li></ul>");
    expect(stored.detailsHtml).toContain('href="https://example.com/brief"');
    expect(stored.detailsHtml).toContain('href="https://example.com/safe"');
    expect(stored.detailsHtml).not.toContain("script");
    expect(stored.detailsHtml).not.toContain("onerror");
    expect(stored.detailsHtml).not.toContain("javascript:");
    expect(stored.detailsHtml).not.toContain("onclick");
    expect(stored.detailsHtml).not.toContain("<img");
    expect(stored.description).toBe(created.task.description);
  });
});
