import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { wholeSecondsMs } from "@/lib/duration";
import { boardCopy } from "@/lib/board-copy";
import { resolveDeskReporter } from "@/lib/desk";
import { deskHtmlToText, isSafeHttpUrl, sanitizeDeskHtml } from "@/lib/desk-html";
import { DESK_DETAILS_MAX, DESK_URL_MAX } from "@/lib/desk-validation";
import { canTransitionDeskTicket } from "@/lib/desk-workflow";
import {
  isBoardPriority,
  isBoardStatus,
  isTerminalBoardStatus,
  legacyStatusForBoardStatus,
  sortBoardListTasks,
  type BoardPriority,
  type BoardStatus,
} from "@/lib/board-workflow";
import { can } from "@/lib/permissions";
import { taskCopy } from "@/lib/task-copy";
import { isTaskSource, type TaskSource } from "@/lib/task-fields";
import { isRealCalendarDate } from "@/lib/time-zone";
import { todoCopy } from "@/lib/todo-copy";
import { canEditTodo, cleanTodoDescription, cleanTodoTitle, type TodoPerson } from "@/lib/todos";
import { validateEmail } from "@/lib/users-validation";

export type BoardActor = { id: string; role: string };

export type BoardDirectoryProject = {
  id: string;
  name: string;
  clientName: string | null;
  openCount: number;
  completedCount: number;
  backlogCount: number;
  trackedMs: number;
};

export type BoardTask = {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: "open" | "done";
  boardStatus: BoardStatus;
  inBacklog: boolean;
  priority: BoardPriority;
  archivedAt: Date | null;
  createdById: string;
  assignees: TodoPerson[];
  trackedMs: number;
  /** `YYYY-MM-DD`, or null when the task has no due date. */
  dueDate: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type BoardWorkspace = {
  project: {
    id: string;
    name: string;
    clientName: string | null;
  };
  tasks: BoardTask[];
  people: TodoPerson[];
};

const taskInclude = {
  assignees: {
    select: {
      userId: true,
      user: { select: { id: true, name: true } },
    },
  },
  timeEntries: {
    select: { startedAt: true, endedAt: true },
  },
} as const;

type TaskRow = Prisma.TodoGetPayload<{ include: typeof taskInclude }>;

export function canUseBoards(actor: BoardActor | null | undefined) {
  return can(actor, "useBoards");
}

/** A running entry counts once it is stopped. */
export function completedTrackedMs(entries: Array<{ startedAt: Date; endedAt: Date | null }>) {
  return entries.reduce((sum, entry) => {
    if (!entry.endedAt) return sum;
    return sum + wholeSecondsMs(entry.startedAt, entry.endedAt);
  }, 0);
}

function asBoardStatus(value: string): BoardStatus {
  return isBoardStatus(value) ? value : "OPEN";
}

function asBoardPriority(value: string): BoardPriority {
  return isBoardPriority(value) ? value : "MEDIUM";
}

function toTask(row: TaskRow): BoardTask {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    description: row.description,
    status: row.status === "done" ? "done" : "open",
    boardStatus: asBoardStatus(row.boardStatus),
    inBacklog: row.inBacklog,
    priority: asBoardPriority(row.priority),
    archivedAt: row.archivedAt,
    createdById: row.createdById,
    assignees: [...row.assignees]
      .sort((a, b) => a.user.name.localeCompare(b.user.name, "en", { sensitivity: "base" }))
      .map((assignee) => ({ id: assignee.user.id, name: assignee.user.name })),
    trackedMs: completedTrackedMs(row.timeEntries),
    dueDate: row.dueDate?.toISOString().slice(0, 10) ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function resolveBoardAssignees(actor: BoardActor, requested: string[] | null) {
  const ids = [
    ...new Set((requested && requested.length > 0 ? requested : [actor.id]).map((id) => id.trim()).filter(Boolean)),
  ];
  if (ids.length === 0) return { ok: false as const, error: boardCopy.unassigned };
  const users = await prisma.user.findMany({
    where: { id: { in: ids }, deactivatedAt: null },
    select: { id: true },
  });
  if (users.length !== ids.length) return { ok: false as const, error: "Choose people who can still sign in." };
  return { ok: true as const, ids };
}

export async function listBoardDirectory(query = ""): Promise<BoardDirectoryProject[]> {
  const needle = query.trim().toLowerCase();
  const projects = await prisma.project.findMany({
    where: { archivedAt: null },
    include: {
      client: { select: { name: true } },
      todos: {
        where: { archivedAt: null },
        select: { boardStatus: true, inBacklog: true, status: true },
      },
      timeEntries: { select: { startedAt: true, endedAt: true } },
    },
  });
  return projects
    .filter((project) => !needle || project.name.toLowerCase().includes(needle))
    .map((project) => {
      const active = project.todos.filter((todo) => !todo.inBacklog);
      return {
        id: project.id,
        name: project.name,
        clientName: project.client?.name ?? null,
        openCount: active.filter((todo) => !isTerminalBoardStatus(asBoardStatus(todo.boardStatus))).length,
        completedCount: active.filter((todo) => asBoardStatus(todo.boardStatus) === "COMPLETED").length,
        backlogCount: project.todos.filter((todo) => todo.inBacklog).length,
        trackedMs: completedTrackedMs(project.timeEntries),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

export async function getBoardWorkspace(projectId: string): Promise<BoardWorkspace | null> {
  const project = await prisma.project.findFirst({
    where: { id: projectId, archivedAt: null },
    include: { client: { select: { name: true } } },
  });
  if (!project) return null;
  const [rows, people] = await Promise.all([
    prisma.todo.findMany({
      where: { projectId: project.id, archivedAt: null },
      include: taskInclude,
    }),
    prisma.user.findMany({
      where: { deactivatedAt: null },
      orderBy: [{ name: "asc" }, { email: "asc" }],
      select: { id: true, name: true },
    }),
  ]);
  return {
    project: {
      id: project.id,
      name: project.name,
      clientName: project.client?.name ?? null,
    },
    tasks: sortBoardListTasks(rows.map(toTask)),
    people,
  };
}

export async function createBoardTask(input: {
  actor: BoardActor;
  projectId: string;
  title: string;
  description?: string | null;
  /** Rich text from Create task. It replaces `description` with its plain text. */
  detailsHtml?: string | null;
  boardStatus?: string | null;
  priority?: string | null;
  assigneeIds?: string[] | null;
  inBacklog?: boolean;
  dueDate?: string | null;
  source?: TaskSource;
}) {
  if (!canUseBoards(input.actor)) return { ok: false as const, error: boardCopy.notFound };
  const title = cleanTodoTitle(input.title);
  if (!title.ok) return title;
  let description: string | null;
  let detailsHtml: string | null = null;
  if (input.detailsHtml !== undefined) {
    const details = cleanDetails(input.detailsHtml);
    if (!details.ok) return details;
    description = details.description;
    detailsHtml = details.detailsHtml;
  } else {
    const cleaned = cleanTodoDescription(input.description);
    if (!cleaned.ok) return cleaned;
    description = cleaned.description;
  }
  const project = await prisma.project.findFirst({
    where: { id: input.projectId, archivedAt: null },
    select: { id: true },
  });
  if (!project) return { ok: false as const, error: boardCopy.notFound };
  const boardStatus = input.inBacklog ? "OPEN" : (input.boardStatus?.trim() || "OPEN");
  if (!isBoardStatus(boardStatus)) return { ok: false as const, error: boardCopy.invalidStatus };
  const priority = input.priority?.trim() || "MEDIUM";
  if (!isBoardPriority(priority)) return { ok: false as const, error: boardCopy.invalidPriority };
  const assignees = await resolveBoardAssignees(input.actor, input.assigneeIds ?? null);
  if (!assignees.ok) return assignees;
  const due = cleanDueDate(input.dueDate ?? null);
  if (!due.ok) return due;
  const row = await prisma.todo.create({
    data: {
      projectId: project.id,
      title: title.title,
      description,
      detailsHtml,
      status: legacyStatusForBoardStatus(boardStatus),
      boardStatus,
      inBacklog: Boolean(input.inBacklog),
      priority,
      dueDate: due.dueDate,
      createdById: input.actor.id,
      reporterId: input.actor.id,
      source: input.source ?? "PROJECT_BOARD",
      assignees: { create: assignees.ids.map((userId) => ({ userId })) },
    },
    include: taskInclude,
  });
  return { ok: true as const, task: toTask(row) };
}

async function loadTask(id: string) {
  // An empty id from a server action would otherwise match any task.
  if (!id) return null;
  return prisma.todo.findFirst({
    where: { id, archivedAt: null, project: { archivedAt: null } },
    include: taskInclude,
  });
}

export type BoardTaskPatch = {
  title?: string;
  description?: string | null;
  /** Rich text from the detail view. It replaces `description` with its plain text. */
  detailsHtml?: string | null;
  websiteUrl?: string | null;
  boardStatus?: string | null;
  priority?: string | null;
  assigneeIds?: string[] | null;
  inBacklog?: boolean;
  /** `YYYY-MM-DD`, or null to clear. */
  dueDate?: string | null;
  /** Setting any reporter field replaces the other two. */
  reporterId?: string | null;
  reporterEmail?: string | null;
  customerId?: string | null;
  source?: string | null;
};

function cleanDetails(html: string | null) {
  if (html && html.length > DESK_DETAILS_MAX) return { ok: false as const, error: todoCopy.descriptionTooLong };
  const sanitized = html ? sanitizeDeskHtml(html) : "";
  const description = cleanTodoDescription(deskHtmlToText(sanitized));
  if (!description.ok) return description;
  return {
    ok: true as const,
    description: description.description,
    detailsHtml: description.description ? sanitized : null,
  };
}

function cleanWebsiteUrl(value: string | null) {
  const url = value?.trim() ?? "";
  if (!url) return { ok: true as const, websiteUrl: null };
  if (url.length > DESK_URL_MAX || !isSafeHttpUrl(url)) return { ok: false as const, error: taskCopy.invalidWebsite };
  return { ok: true as const, websiteUrl: url };
}

function cleanDueDate(value: string | null) {
  const date = value?.trim() ?? "";
  if (!date) return { ok: true as const, dueDate: null };
  if (!isRealCalendarDate(date)) return { ok: false as const, error: taskCopy.invalidDueDate };
  return { ok: true as const, dueDate: new Date(`${date}T00:00:00.000Z`) };
}

async function resolveReporter(patch: BoardTaskPatch, currentReporterId: string | null) {
  const invalid = { ok: false as const, error: taskCopy.invalidReporter };
  const none = { reporterId: null, reporterEmail: null, customerId: null };
  const email = patch.reporterEmail?.trim() ?? "";
  if (patch.customerId) {
    const customer = await prisma.deskCustomer.findFirst({
      where: { id: patch.customerId, active: true },
      select: { id: true, email: true },
    });
    if (!customer) return invalid;
    return { ok: true as const, data: { ...none, customerId: customer.id, reporterEmail: customer.email } };
  }
  if (email) {
    const parsed = validateEmail(email);
    if (!parsed.ok) return { ok: false as const, error: parsed.error };
    const resolved = await resolveDeskReporter(null, parsed.email);
    if (!resolved.ok) return invalid;
    return {
      ok: true as const,
      data: { ...none, customerId: resolved.customerId, reporterEmail: resolved.reporterEmail },
    };
  }
  if (patch.reporterId) {
    const user = await prisma.user.findUnique({
      where: { id: patch.reporterId },
      select: { id: true, deactivatedAt: true },
    });
    if (!user || (user.deactivatedAt && user.id !== currentReporterId)) return invalid;
    return { ok: true as const, data: { ...none, reporterId: user.id } };
  }
  return { ok: true as const, data: none };
}

/** Writes only the fields that were sent, so a concurrent change to another field is kept. */
export async function updateBoardTask(
  input: BoardTaskPatch & {
    actor: BoardActor;
    id: string;
    /** The detail view may clear every assignee. Other callers fall back to the actor. */
    allowUnassigned?: boolean;
  },
) {
  if (!canUseBoards(input.actor)) return { ok: false as const, error: boardCopy.notFound };
  const existing = await loadTask(input.id);
  if (!existing) return { ok: false as const, error: boardCopy.taskNotFound };
  const data: Prisma.TodoUncheckedUpdateInput = {};

  if (input.title != null) {
    const title = cleanTodoTitle(input.title);
    if (!title.ok) return title;
    data.title = title.title;
  }
  if (input.detailsHtml !== undefined) {
    const details = cleanDetails(input.detailsHtml);
    if (!details.ok) return details;
    data.description = details.description;
    data.detailsHtml = details.detailsHtml;
  } else if (input.description !== undefined) {
    const description = cleanTodoDescription(input.description);
    if (!description.ok) return description;
    data.description = description.description;
    // The rich copy no longer matches once the plain text changes.
    if (description.description !== existing.description) data.detailsHtml = null;
  }
  if (input.websiteUrl !== undefined) {
    const website = cleanWebsiteUrl(input.websiteUrl);
    if (!website.ok) return website;
    data.websiteUrl = website.websiteUrl;
  }
  if (input.boardStatus != null) {
    const boardStatus = input.boardStatus.trim();
    if (!isBoardStatus(boardStatus)) return { ok: false as const, error: boardCopy.invalidStatus };
    data.boardStatus = boardStatus;
    data.status = legacyStatusForBoardStatus(boardStatus);
  }
  if (input.priority != null) {
    const priority = input.priority.trim();
    if (!isBoardPriority(priority)) return { ok: false as const, error: boardCopy.invalidPriority };
    data.priority = priority;
  }
  if (input.inBacklog !== undefined) data.inBacklog = input.inBacklog;
  if (input.dueDate !== undefined) {
    const due = cleanDueDate(input.dueDate);
    if (!due.ok) return due;
    data.dueDate = due.dueDate;
  }
  if (input.reporterId !== undefined || input.reporterEmail !== undefined || input.customerId !== undefined) {
    const reporter = await resolveReporter(input, existing.reporterId);
    if (!reporter.ok) return reporter;
    Object.assign(data, reporter.data);
  }
  if (input.source !== undefined) {
    if (input.source !== null && !isTaskSource(input.source)) {
      return { ok: false as const, error: taskCopy.invalidSource };
    }
    data.source = input.source;
  }

  let assigneeIds: string[] | null = null;
  if (input.assigneeIds != null) {
    const current = new Set(existing.assignees.map((assignee) => assignee.userId));
    const requested = [...new Set(input.assigneeIds.map((id) => id.trim()).filter(Boolean))];
    // People already on the task may stay even if their account was since deactivated.
    const added = requested.filter((id) => !current.has(id));
    if (added.length) {
      const checked = await resolveBoardAssignees(input.actor, added);
      if (!checked.ok) return checked;
    }
    assigneeIds = requested.length || input.allowUnassigned ? requested : [input.actor.id];
  }

  const row = await prisma.$transaction(async (tx) => {
    if (assigneeIds) await tx.todoAssignee.deleteMany({ where: { todoId: existing.id } });
    return tx.todo.update({
      where: { id: existing.id },
      data: {
        ...data,
        updatedAt: new Date(),
        ...(assigneeIds ? { assignees: { create: assigneeIds.map((userId) => ({ userId })) } } : {}),
      },
      include: taskInclude,
    });
  });
  return { ok: true as const, task: toTask(row) };
}

/** A workflow button: the Support Queue transition rules, applied only if nobody moved the task first. */
export async function transitionBoardTask(input: { actor: BoardActor; id: string; to: string }) {
  if (!canUseBoards(input.actor)) return { ok: false as const, error: boardCopy.notFound };
  const existing = await loadTask(input.id);
  if (!existing) return { ok: false as const, error: boardCopy.taskNotFound };
  const from = asBoardStatus(existing.boardStatus);
  if (!isBoardStatus(input.to)) return { ok: false as const, error: boardCopy.invalidStatus };
  if (!canTransitionDeskTicket(from, input.to)) return { ok: false as const, error: taskCopy.transitionNotAllowed };
  const moved = await prisma.todo.updateMany({
    where: { id: existing.id, boardStatus: existing.boardStatus },
    data: { boardStatus: input.to, status: legacyStatusForBoardStatus(input.to) },
  });
  if (moved.count !== 1) return { ok: false as const, error: taskCopy.statusChanged };
  const task = await loadTask(existing.id);
  if (!task) return { ok: false as const, error: boardCopy.taskNotFound };
  return { ok: true as const, task: toTask(task) };
}

export async function moveBoardTaskToBoard(actor: BoardActor, id: string) {
  return updateBoardTask({ actor, id, inBacklog: false, boardStatus: "OPEN" });
}

export async function moveBoardTaskToBacklog(actor: BoardActor, id: string) {
  return updateBoardTask({ actor, id, inBacklog: true });
}

export async function archiveBoardTask(actor: BoardActor, id: string) {
  const existing = await loadTask(id);
  if (!existing) return { ok: false as const, error: boardCopy.taskNotFound };
  if (!canEditTodo(actor, existing.createdById)) {
    return { ok: false as const, error: "You can only change to-dos you created." };
  }
  const row = await prisma.todo.update({
    where: { id: existing.id },
    data: { archivedAt: new Date() },
    include: taskInclude,
  });
  return { ok: true as const, task: toTask(row) };
}

export function serializeBoardTask(task: BoardTask) {
  return {
    ...task,
    archivedAt: task.archivedAt?.toISOString() ?? null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}
