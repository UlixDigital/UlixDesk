import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { boardCopy } from "@/lib/board-copy";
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
import { cleanTodoDescription, cleanTodoTitle, type TodoPerson } from "@/lib/todos";
import { canEditTodo } from "@/lib/todos";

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
    return sum + Math.max(0, entry.endedAt.getTime() - entry.startedAt.getTime());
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
  boardStatus?: string | null;
  priority?: string | null;
  assigneeIds?: string[] | null;
  inBacklog?: boolean;
}) {
  if (!canUseBoards(input.actor)) return { ok: false as const, error: boardCopy.notFound };
  const title = cleanTodoTitle(input.title);
  if (!title.ok) return title;
  const description = cleanTodoDescription(input.description);
  if (!description.ok) return description;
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
  const row = await prisma.todo.create({
    data: {
      projectId: project.id,
      title: title.title,
      description: description.description,
      status: legacyStatusForBoardStatus(boardStatus),
      boardStatus,
      inBacklog: Boolean(input.inBacklog),
      priority,
      createdById: input.actor.id,
      assignees: { create: assignees.ids.map((userId) => ({ userId })) },
    },
    include: taskInclude,
  });
  return { ok: true as const, task: toTask(row) };
}

async function loadTask(id: string) {
  return prisma.todo.findFirst({
    where: { id, archivedAt: null, project: { archivedAt: null } },
    include: taskInclude,
  });
}

export async function updateBoardTask(input: {
  actor: BoardActor;
  id: string;
  title?: string;
  description?: string | null;
  boardStatus?: string | null;
  priority?: string | null;
  assigneeIds?: string[] | null;
  inBacklog?: boolean;
}) {
  if (!canUseBoards(input.actor)) return { ok: false as const, error: boardCopy.notFound };
  const existing = await loadTask(input.id);
  if (!existing) return { ok: false as const, error: boardCopy.taskNotFound };
  const title = input.title == null ? { ok: true as const, title: existing.title } : cleanTodoTitle(input.title);
  if (!title.ok) return title;
  const description =
    input.description === undefined
      ? { ok: true as const, description: existing.description }
      : cleanTodoDescription(input.description);
  if (!description.ok) return description;
  const boardStatus = input.boardStatus == null ? asBoardStatus(existing.boardStatus) : input.boardStatus.trim();
  if (!isBoardStatus(boardStatus)) return { ok: false as const, error: boardCopy.invalidStatus };
  const priority = input.priority == null ? asBoardPriority(existing.priority) : input.priority.trim();
  if (!isBoardPriority(priority)) return { ok: false as const, error: boardCopy.invalidPriority };
  const keepAssignees = input.assigneeIds == null;
  const assignees = keepAssignees
    ? { ok: true as const, ids: existing.assignees.map((assignee) => assignee.userId) }
    : await resolveBoardAssignees(input.actor, input.assigneeIds ?? null);
  if (!assignees.ok) return assignees;
  const inBacklog = input.inBacklog ?? existing.inBacklog;
  const row = await prisma.$transaction(async (tx) => {
    if (!keepAssignees) await tx.todoAssignee.deleteMany({ where: { todoId: existing.id } });
    return tx.todo.update({
      where: { id: existing.id },
      data: {
        title: title.title,
        description: description.description,
        boardStatus,
        status: legacyStatusForBoardStatus(boardStatus),
        priority,
        inBacklog,
        ...(keepAssignees ? {} : { assignees: { create: assignees.ids.map((userId) => ({ userId })) } }),
      },
      include: taskInclude,
    });
  });
  return { ok: true as const, task: toTask(row) };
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
