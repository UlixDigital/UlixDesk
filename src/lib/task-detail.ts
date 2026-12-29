/**
 * The project task detail view. It carries the Support Queue ticket fields onto
 * a project to-do. Access follows Project boards: anyone with `useBoards`.
 * Comments are stored only. Nothing here sends email, and tasks never appear on
 * the customer portal.
 */
import { getWorkspaceTimeZone } from "@/lib/bill-rates";
import { boardCopy } from "@/lib/board-copy";
import { isBoardPriority, isBoardStatus, type BoardPriority, type BoardStatus } from "@/lib/board-workflow";
import { canUseBoards, completedTrackedMs, type BoardActor } from "@/lib/boards";
import { prisma } from "@/lib/db";
import { listDeskReporterCustomers } from "@/lib/desk";
import { validateDeskAttachment } from "@/lib/desk-attachments";
import { sanitizeDeskComment } from "@/lib/desk-comments";
import { sanitizeDeskHtml } from "@/lib/desk-html";
import { taskCopy } from "@/lib/task-copy";
import { taskKey } from "@/lib/task-fields";
import { canEditTodo } from "@/lib/todos";

export const TASK_COMMENT_VISIBILITIES = ["INTERNAL", "CUSTOMER"] as const;
export type TaskCommentVisibility = (typeof TASK_COMMENT_VISIBILITIES)[number];

export type TaskCommentView = {
  id: string;
  authorType: "STAFF";
  visibility: TaskCommentVisibility;
  authorName: string;
  body: string;
  createdAt: string;
  createdAtLabel: string;
};

export type TaskAttachmentView = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedByName: string | null;
  createdAtLabel: string;
  canDelete: boolean;
};

export type TaskDetailView = {
  id: string;
  key: string;
  project: { id: string; name: string; clientName: string | null };
  title: string;
  description: string | null;
  detailsHtml: string;
  websiteUrl: string | null;
  boardStatus: BoardStatus;
  priority: BoardPriority;
  inBacklog: boolean;
  dueDate: string | null;
  source: string | null;
  reporterId: string | null;
  reporterEmail: string | null;
  reporter: { id: string; name: string; email: string } | null;
  customer: { id: string; name: string; email: string; company: string | null } | null;
  assignees: Array<{ id: string; name: string }>;
  createdByName: string;
  createdAt: string;
  createdAtLabel: string;
  updatedAt: string;
  updatedAtLabel: string;
  trackedMs: number;
  comments: TaskCommentView[];
  attachments: TaskAttachmentView[];
  canArchive: boolean;
};

export type TaskDetailOptions = {
  people: Array<{ id: string; name: string; email: string }>;
  customers: Array<{ id: string; name: string; email: string; company: string | null }>;
};

/** `en-GB` date and time, matching the Support Queue, in the workspace zone (Asia/Colombo by default). */
export function formatTaskDateTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone,
  }).format(date);
}

/** Older tasks have plain text only, so it is shown as paragraphs. */
export function plainTextToDetailsHtml(text: string | null) {
  if (!text) return "";
  const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped
    .split(/\n{2,}/)
    .map((block) => `<p>${block.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function openTask(id: string) {
  return { id, archivedAt: null, project: { archivedAt: null } };
}

const person = { select: { id: true, name: true, email: true } } as const;
const commentInclude = { author: person } as const;
const attachmentSelect = {
  id: true,
  fileName: true,
  mimeType: true,
  sizeBytes: true,
  createdAt: true,
  uploadedById: true,
  uploadedBy: person,
} as const;

type CommentRow = {
  id: string;
  visibility: TaskCommentVisibility;
  body: string;
  createdAt: Date;
  author: { name: string } | null;
};

function serializeTaskComment(comment: CommentRow, timeZone: string): TaskCommentView {
  return {
    id: comment.id,
    authorType: "STAFF",
    visibility: comment.visibility,
    authorName: comment.author?.name ?? "Staff",
    body: sanitizeDeskHtml(comment.body),
    createdAt: comment.createdAt.toISOString(),
    createdAtLabel: formatTaskDateTime(comment.createdAt, timeZone),
  };
}

export async function getTaskDetail(actor: BoardActor, taskId: string): Promise<TaskDetailView | null> {
  if (!canUseBoards(actor) || !taskId) return null;
  const row = await prisma.todo.findFirst({
    where: openTask(taskId),
    include: {
      project: { select: { id: true, name: true, client: { select: { name: true } } } },
      createdBy: person,
      reporter: person,
      customer: { select: { id: true, name: true, email: true, company: true } },
      assignees: { select: { user: { select: { id: true, name: true } } } },
      timeEntries: { select: { startedAt: true, endedAt: true } },
      comments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: commentInclude },
      attachments: { orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: attachmentSelect },
    },
  });
  if (!row) return null;
  const timeZone = await getWorkspaceTimeZone();
  const canEdit = canEditTodo(actor, row.createdById);
  return {
    id: row.id,
    key: taskKey(row.id),
    project: { id: row.project.id, name: row.project.name, clientName: row.project.client?.name ?? null },
    title: row.title,
    description: row.description,
    detailsHtml: row.detailsHtml ? sanitizeDeskHtml(row.detailsHtml) : plainTextToDetailsHtml(row.description),
    websiteUrl: row.websiteUrl,
    boardStatus: isBoardStatus(row.boardStatus) ? row.boardStatus : "OPEN",
    priority: isBoardPriority(row.priority) ? row.priority : "MEDIUM",
    inBacklog: row.inBacklog,
    dueDate: row.dueDate?.toISOString().slice(0, 10) ?? null,
    source: row.source,
    reporterId: row.reporterId,
    reporterEmail: row.reporterEmail,
    reporter: row.reporter,
    customer: row.customer,
    assignees: row.assignees
      .map((assignee) => assignee.user)
      .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" })),
    createdByName: row.createdBy.name,
    createdAt: row.createdAt.toISOString(),
    createdAtLabel: formatTaskDateTime(row.createdAt, timeZone),
    updatedAt: row.updatedAt.toISOString(),
    updatedAtLabel: formatTaskDateTime(row.updatedAt, timeZone),
    trackedMs: completedTrackedMs(row.timeEntries),
    comments: row.comments.map((comment) => serializeTaskComment(comment, timeZone)),
    attachments: row.attachments.map((file) => ({
      id: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      uploadedByName: file.uploadedBy?.name ?? null,
      createdAtLabel: formatTaskDateTime(file.createdAt, timeZone),
      canDelete: canEdit || file.uploadedById === actor.id,
    })),
    canArchive: canEdit,
  };
}

export async function listTaskDetailOptions(): Promise<TaskDetailOptions> {
  const [people, customers] = await Promise.all([
    prisma.user.findMany({
      where: { deactivatedAt: null },
      orderBy: [{ name: "asc" }, { email: "asc" }],
      select: { id: true, name: true, email: true },
    }),
    listDeskReporterCustomers(),
  ]);
  return { people, customers };
}

type Failure = { ok: false; error: string; status: 400 | 403 | 404 };

const notFound: Failure = { ok: false, error: boardCopy.taskNotFound, status: 404 };

async function findOpenTask(actor: BoardActor, taskId: string) {
  // An empty id would otherwise match any task.
  if (!canUseBoards(actor) || !taskId) return null;
  return prisma.todo.findFirst({ where: openTask(taskId), select: { id: true, createdById: true, projectId: true } });
}

async function touch(taskId: string) {
  await prisma.todo.update({ where: { id: taskId }, data: { updatedAt: new Date() } });
}

export async function listTaskComments(actor: BoardActor, taskId: string) {
  const task = await findOpenTask(actor, taskId);
  if (!task) return notFound;
  const [rows, timeZone] = await Promise.all([
    prisma.todoComment.findMany({
      where: { todoId: task.id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: commentInclude,
    }),
    getWorkspaceTimeZone(),
  ]);
  return { ok: true as const, comments: rows.map((row) => serializeTaskComment(row, timeZone)) };
}

/** Omitted visibility is an Internal Note, the safer of the two. */
export async function addTaskComment(actor: BoardActor, taskId: string, body: unknown, visibility?: unknown) {
  const task = await findOpenTask(actor, taskId);
  if (!task) return notFound;
  const value = visibility == null || visibility === "" ? "INTERNAL" : visibility;
  if (!TASK_COMMENT_VISIBILITIES.includes(value as TaskCommentVisibility)) {
    return { ok: false as const, error: "Choose Internal Notes or Customer Comments.", status: 400 as const };
  }
  const parsed = sanitizeDeskComment(body);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, status: 400 as const };
  const row = await prisma.todoComment.create({
    data: {
      todoId: task.id,
      authorId: actor.id,
      body: parsed.body,
      visibility: value as TaskCommentVisibility,
    },
    include: commentInclude,
  });
  await touch(task.id);
  return {
    ok: true as const,
    projectId: task.projectId,
    comment: serializeTaskComment(row, await getWorkspaceTimeZone()),
  };
}

export async function addTaskAttachments(
  actor: BoardActor,
  taskId: string,
  files: Array<{ fileName: string; mimeType: string; sizeBytes: number; content: Buffer }>,
) {
  const task = await findOpenTask(actor, taskId);
  if (!task) return notFound;
  if (!files.length) return { ok: false as const, error: "Choose a file to upload.", status: 400 as const };
  const existingCount = await prisma.todoAttachment.count({ where: { todoId: task.id } });
  const rows = [];
  // Every file is checked before any is stored, so a rejected upload saves nothing.
  for (const file of files) {
    const checked = validateDeskAttachment({
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      existingCount,
      incomingCount: files.length,
      subject: "task",
    });
    if (!checked.ok) return { ok: false as const, error: checked.error, status: 400 as const };
    rows.push({
      todoId: task.id,
      uploadedById: actor.id,
      fileName: checked.fileName,
      mimeType: checked.mimeType,
      sizeBytes: checked.sizeBytes,
      content: Uint8Array.from(file.content),
    });
  }
  const created = await prisma.$transaction(
    rows.map((data) =>
      prisma.todoAttachment.create({
        data,
        select: { id: true, fileName: true, mimeType: true, sizeBytes: true },
      }),
    ),
  );
  await touch(task.id);
  return { ok: true as const, projectId: task.projectId, attachments: created };
}

/** The attachment id is only honoured under its own task. */
export async function getTaskAttachment(actor: BoardActor, taskId: string, attachmentId: string) {
  const task = await findOpenTask(actor, taskId);
  if (!task) return null;
  return prisma.todoAttachment.findFirst({ where: { id: attachmentId, todoId: task.id } });
}

export async function deleteTaskAttachment(actor: BoardActor, taskId: string, attachmentId: string) {
  const task = await findOpenTask(actor, taskId);
  if (!task) return notFound;
  const file = await prisma.todoAttachment.findFirst({
    where: { id: attachmentId, todoId: task.id },
    select: { id: true, uploadedById: true },
  });
  if (!file) return { ok: false as const, error: taskCopy.attachmentNotFound, status: 404 as const };
  if (file.uploadedById !== actor.id && !canEditTodo(actor, task.createdById)) {
    return { ok: false as const, error: taskCopy.attachmentDeleteDenied, status: 403 as const };
  }
  await prisma.todoAttachment.deleteMany({ where: { id: file.id } });
  await touch(task.id);
  return { ok: true as const, projectId: task.projectId };
}
