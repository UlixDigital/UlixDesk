import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as downloadAttachment, DELETE as removeAttachment } from "@/app/api/boards/tasks/[taskId]/attachments/[attachmentId]/route";
import { POST as uploadAttachments } from "@/app/api/boards/tasks/[taskId]/attachments/route";
import { GET as listComments, POST as postComment } from "@/app/api/boards/tasks/[taskId]/comments/route";
import { PATCH as patchTask } from "@/app/api/boards/tasks/[taskId]/route";
import { apiCodes } from "@/lib/api-errors";
import { createBoardTask } from "@/lib/boards";
import { prisma } from "@/lib/db";
import { createProject } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { signInAs } from "@/lib/test-actor";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

const origin = "http://127.0.0.1:3000";

function headers(cookie?: string, contentType?: string) {
  const next = new Headers({ host: "127.0.0.1:3000" });
  if (contentType) next.set("content-type", contentType);
  if (cookie) next.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return next;
}

async function seed() {
  const author = await signInAs("member", "api-author@ulix.test");
  const colleague = await signInAs("member", "api-colleague@ulix.test");
  const project = await createProject({ name: "API parity", description: null, clientId: null, billable: true });
  const created = await createBoardTask({ actor: author.user, projectId: project.id, title: "API task" });
  if (!created.ok) throw new Error(created.error);
  return { author, colleague, taskId: created.task.id };
}

function upload(taskId: string, cookie: string | undefined, name: string, type: string) {
  const form = new FormData();
  form.append("attachments", new File(["file body"], name, { type }));
  return uploadAttachments(
    new Request(`${origin}/api/boards/tasks/${taskId}/attachments`, {
      method: "POST",
      headers: headers(cookie),
      body: form,
    }),
    { params: Promise.resolve({ taskId }) },
  );
}

describe("task detail API", () => {
  it("requires a session on every new route", async () => {
    const { taskId } = await seed();
    const params = { params: Promise.resolve({ taskId }) };
    const file = { params: Promise.resolve({ taskId, attachmentId: "any" }) };
    const url = `${origin}/api/boards/tasks/${taskId}`;
    const responses = await Promise.all([
      listComments(new Request(`${url}/comments`, { headers: headers() }), params),
      postComment(
        new Request(`${url}/comments`, {
          method: "POST",
          headers: headers(undefined, "application/json"),
          body: JSON.stringify({ body: "Hi" }),
        }),
        params,
      ),
      upload(taskId, undefined, "a.txt", "text/plain"),
      downloadAttachment(new Request(`${url}/attachments/any`, { headers: headers() }), file),
      removeAttachment(new Request(`${url}/attachments/any`, { method: "DELETE", headers: headers() }), file),
    ]);
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401, 401, 401]);
    expect(await prisma.todoComment.count()).toBe(0);
    expect(await prisma.todoAttachment.count()).toBe(0);
  });

  it("posts and lists comments, and reports a missing task", async () => {
    const { author, taskId } = await seed();
    const post = (id: string, body: unknown) =>
      postComment(
        new Request(`${origin}/api/boards/tasks/${id}/comments`, {
          method: "POST",
          headers: headers(author.cookie, "application/json"),
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ taskId: id }) },
      );
    expect((await post(taskId, { body: "Team only" })).status).toBe(201);
    expect((await post(taskId, { body: "For the customer", visibility: "CUSTOMER" })).status).toBe(201);
    expect((await post(taskId, { body: "" })).status).toBe(400);
    const missing = await post("missing", { body: "Hi" });
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ code: apiCodes.BOARD_NOT_FOUND });

    const listed = await listComments(
      new Request(`${origin}/api/boards/tasks/${taskId}/comments`, { headers: headers(author.cookie) }),
      { params: Promise.resolve({ taskId }) },
    );
    const body = (await listed.json()) as { comments: Array<{ visibility: string }> };
    expect(body.comments.map((comment) => comment.visibility)).toEqual(["INTERNAL", "CUSTOMER"]);
  });

  it("uploads, previews, downloads, and deletes attachments safely", async () => {
    const { author, colleague, taskId } = await seed();
    expect((await upload(taskId, author.cookie, "shot.png", "image/png")).status).toBe(201);
    expect((await upload(taskId, author.cookie, "අංක.txt", "text/plain")).status).toBe(201);
    expect((await upload(taskId, author.cookie, "page.html", "text/html")).status).toBe(400);
    const notMultipart = await uploadAttachments(
      new Request(`${origin}/api/boards/tasks/${taskId}/attachments`, {
        method: "POST",
        headers: headers(author.cookie, "application/json"),
        body: "{}",
      }),
      { params: Promise.resolve({ taskId }) },
    );
    expect(notMultipart.status).toBe(415);

    const files = await prisma.todoAttachment.findMany({ orderBy: { createdAt: "asc" } });
    const get = (attachmentId: string) =>
      downloadAttachment(
        new Request(`${origin}/api/boards/tasks/${taskId}/attachments/${attachmentId}`, {
          headers: headers(colleague.cookie),
        }),
        { params: Promise.resolve({ taskId, attachmentId }) },
      );
    const image = await get(files[0].id);
    expect(image.status).toBe(200);
    expect(image.headers.get("content-disposition")).toBe('inline; filename="shot.png"');
    expect(image.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await image.text()).toBe("file body");
    const text = await get(files[1].id);
    expect(text.headers.get("content-disposition")).toBe(
      `attachment; filename="___.txt"; filename*=UTF-8''${encodeURIComponent("අංක.txt")}`,
    );

    const remove = (cookie: string) =>
      removeAttachment(
        new Request(`${origin}/api/boards/tasks/${taskId}/attachments/${files[0].id}`, {
          method: "DELETE",
          headers: headers(cookie),
        }),
        { params: Promise.resolve({ taskId, attachmentId: files[0].id }) },
      );
    expect((await remove(colleague.cookie)).status).toBe(403);
    expect((await remove(author.cookie)).status).toBe(200);
    expect(await prisma.todoAttachment.count()).toBe(1);
  });

  it("accepts the parity fields on PATCH", async () => {
    const { author, colleague, taskId } = await seed();
    const response = await patchTask(
      new Request(`${origin}/api/boards/tasks/${taskId}`, {
        method: "PATCH",
        headers: headers(author.cookie, "application/json"),
        body: JSON.stringify({
          dueDate: "2027-03-01",
          websiteUrl: "https://example.com",
          reporterId: colleague.user.id,
          source: "API",
        }),
      }),
      { params: Promise.resolve({ taskId }) },
    );
    expect(response.status).toBe(200);
    const row = await prisma.todo.findUniqueOrThrow({ where: { id: taskId } });
    expect(row).toMatchObject({ websiteUrl: "https://example.com", reporterId: colleague.user.id, source: "API" });
    expect(row.dueDate?.toISOString()).toBe("2027-03-01T00:00:00.000Z");
  });
});
