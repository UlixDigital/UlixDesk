import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET as listBoards } from "@/app/api/boards/route";
import { GET as getBoard } from "@/app/api/boards/[projectId]/route";
import { POST as createTask } from "@/app/api/boards/[projectId]/tasks/route";
import { PATCH as patchTask } from "@/app/api/boards/tasks/[taskId]/route";
import { POST as moveBacklog } from "@/app/api/boards/tasks/[taskId]/backlog/route";
import { apiCodes } from "@/lib/api-errors";
import { authCopy } from "@/lib/auth-copy";
import { prisma } from "@/lib/db";
import { createProject } from "@/lib/projects";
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
  const next = new Headers({ host: "127.0.0.1:3000" });
  if (json) next.set("content-type", "application/json");
  if (cookie) next.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return next;
}

describe("project board API auth", () => {
  it("blocks unauthenticated callers and allows owner, manager, and member", async () => {
    const project = await createProject({ name: "Auth board", description: null, clientId: null, billable: true });
    const owner = await signInAs("owner", "boards-owner@ulix.test");
    const manager = await signInAs("manager", "boards-manager@ulix.test");
    const member = await signInAs("member", "boards-member@ulix.test");

    const anonymous = await listBoards(new Request("http://127.0.0.1:3000/api/boards", { headers: headers() }));
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toEqual({ error: authCopy.apiAuthRequired, code: apiCodes.AUTH_REQUIRED });

    for (const person of [owner, manager, member]) {
      const listed = await listBoards(
        new Request("http://127.0.0.1:3000/api/boards", { headers: headers(person.cookie) }),
      );
      expect(listed.status, person.user.role).toBe(200);
      const workspace = await getBoard(
        new Request(`http://127.0.0.1:3000/api/boards/${project.id}`, { headers: headers(person.cookie) }),
        { params: Promise.resolve({ projectId: project.id }) },
      );
      expect(workspace.status, person.user.role).toBe(200);
    }

    const created = await createTask(
      new Request(`http://127.0.0.1:3000/api/boards/${project.id}/tasks`, {
        method: "POST",
        headers: headers(member.cookie, true),
        body: JSON.stringify({
          title: "Member task",
          boardStatus: "AI_REVIEW",
          priority: "URGENT",
          dueDate: "2027-01-15",
        }),
      }),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as {
      task: { id: string; boardStatus: string; status: string; dueDate: string | null };
    };
    expect(createdBody.task.boardStatus).toBe("AI_REVIEW");
    expect(createdBody.task.status).toBe("open");
    expect(createdBody.task.dueDate).toBe("2027-01-15");

    const rich = await createTask(
      new Request(`http://127.0.0.1:3000/api/boards/${project.id}/tasks`, {
        method: "POST",
        headers: headers(member.cookie, true),
        body: JSON.stringify({
          title: "Rich API task",
          detailsHtml:
            '<p>Keep <strong>this</strong></p><script>alert(1)</script><img src=x onerror="alert(1)"><a href="javascript:alert(1)">bad</a>',
        }),
      }),
      { params: Promise.resolve({ projectId: project.id }) },
    );
    expect(rich.status).toBe(201);
    const richBody = (await rich.json()) as { task: { id: string; description: string | null } };
    expect(richBody.task.description).toBe("Keep this\nbad");
    const storedRich = await prisma.todo.findUniqueOrThrow({ where: { id: richBody.task.id } });
    expect(storedRich.detailsHtml).toContain("<strong>this</strong>");
    expect(storedRich.detailsHtml).not.toContain("script");
    expect(storedRich.detailsHtml).not.toContain("onerror");
    expect(storedRich.detailsHtml).not.toContain("javascript:");
    expect(storedRich.description).toBe("Keep this\nbad");

    const patched = await patchTask(
      new Request(`http://127.0.0.1:3000/api/boards/tasks/${createdBody.task.id}`, {
        method: "PATCH",
        headers: headers(manager.cookie, true),
        body: JSON.stringify({ boardStatus: "COMPLETED" }),
      }),
      { params: Promise.resolve({ taskId: createdBody.task.id }) },
    );
    expect(patched.status).toBe(200);
    const patchedBody = (await patched.json()) as { task: { status: string; boardStatus: string } };
    expect(patchedBody.task.boardStatus).toBe("COMPLETED");
    expect(patchedBody.task.status).toBe("done");

    const backlog = await moveBacklog(
      new Request(`http://127.0.0.1:3000/api/boards/tasks/${createdBody.task.id}/backlog`, {
        method: "POST",
        headers: headers(owner.cookie, true),
        body: JSON.stringify({ destination: "backlog" }),
      }),
      { params: Promise.resolve({ taskId: createdBody.task.id }) },
    );
    expect(backlog.status).toBe(200);
  });
});
