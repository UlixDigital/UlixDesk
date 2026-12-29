"use server";

import { revalidatePath } from "next/cache";
import { gateMutation } from "@/lib/auth";
import { boardCopy } from "@/lib/board-copy";
import {
  archiveBoardTask,
  canUseBoards,
  createBoardTask,
  moveBoardTaskToBacklog,
  moveBoardTaskToBoard,
  transitionBoardTask,
  updateBoardTask,
  type BoardTaskPatch,
} from "@/lib/boards";
import { TODO_DESCRIPTION_MAX } from "@/lib/todo-copy";

export type BoardActionState = {
  error: string | null;
  notice: string | null;
  projectId?: string;
  taskId?: string;
};

function refreshBoards(projectId?: string) {
  revalidatePath("/boards");
  revalidatePath("/my-desk");
  if (projectId) revalidatePath(`/boards/${projectId}`);
}

async function actor() {
  const gate = await gateMutation();
  if (!gate.ok) return { ok: false as const, error: gate.error };
  if (!canUseBoards(gate.user)) return { ok: false as const, error: boardCopy.notFound };
  return { ok: true as const, user: gate.user };
}

function clipDescription(value: string | null | undefined) {
  if (value == null) return null;
  const text = value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!text) return null;
  return text.slice(0, TODO_DESCRIPTION_MAX);
}

export async function createBoardTaskAction(input: {
  projectId: string;
  title: string;
  description?: string | null;
  detailsHtml?: string | null;
  boardStatus?: string | null;
  priority?: string | null;
  assigneeIds?: string[] | null;
  inBacklog?: boolean;
  dueDate?: string | null;
  fromPlanner?: boolean;
}): Promise<BoardActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const created = await createBoardTask({
    actor: gate.user,
    projectId: input.projectId,
    title: input.title,
    description: clipDescription(input.description),
    detailsHtml: input.detailsHtml,
    boardStatus: input.boardStatus,
    priority: input.priority,
    assigneeIds: input.assigneeIds,
    inBacklog: input.inBacklog,
    dueDate: input.dueDate,
    source: input.fromPlanner ? "PLANNER" : "PROJECT_BOARD",
  });
  if (!created.ok) return { error: created.error, notice: null };
  refreshBoards(created.task.projectId);
  return {
    error: null,
    notice: boardCopy.createdNotice,
    projectId: created.task.projectId,
    taskId: created.task.id,
  };
}

export async function updateBoardTaskAction(input: {
  id: string;
  title?: string;
  description?: string | null;
  boardStatus?: string | null;
  priority?: string | null;
  assigneeIds?: string[] | null;
  inBacklog?: boolean;
}): Promise<BoardActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const updated = await updateBoardTask({
    actor: gate.user,
    id: input.id,
    title: input.title,
    description: input.description === undefined ? undefined : clipDescription(input.description),
    boardStatus: input.boardStatus,
    priority: input.priority,
    assigneeIds: input.assigneeIds,
    inBacklog: input.inBacklog,
  });
  if (!updated.ok) return { error: updated.error, notice: null };
  refreshBoards(updated.task.projectId);
  return { error: null, notice: null, projectId: updated.task.projectId, taskId: updated.task.id };
}

export async function moveBoardTaskAction(id: string, destination: "board" | "backlog"): Promise<BoardActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const moved =
    destination === "board" ? await moveBoardTaskToBoard(gate.user, id) : await moveBoardTaskToBacklog(gate.user, id);
  if (!moved.ok) return { error: moved.error, notice: null };
  refreshBoards(moved.task.projectId);
  return { error: null, notice: null, projectId: moved.task.projectId, taskId: moved.task.id };
}

export async function archiveBoardTaskAction(id: string): Promise<BoardActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const archived = await archiveBoardTask(gate.user, id);
  if (!archived.ok) return { error: archived.error, notice: null };
  refreshBoards(archived.task.projectId);
  return { error: null, notice: null, projectId: archived.task.projectId, taskId: archived.task.id };
}

/** Saves one or more fields from the task detail view. `source` is set on create, not edited here. */
export async function updateTaskDetailAction(
  id: string,
  patch: Omit<BoardTaskPatch, "boardStatus" | "description" | "source"> & { boardStatus?: string },
): Promise<BoardActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const updated = await updateBoardTask({
    actor: gate.user,
    id,
    title: patch.title,
    detailsHtml: patch.detailsHtml,
    websiteUrl: patch.websiteUrl,
    boardStatus: patch.boardStatus,
    priority: patch.priority,
    assigneeIds: patch.assigneeIds,
    inBacklog: patch.inBacklog,
    dueDate: patch.dueDate,
    reporterId: patch.reporterId,
    reporterEmail: patch.reporterEmail,
    customerId: patch.customerId,
    allowUnassigned: true,
  });
  if (!updated.ok) return { error: updated.error, notice: null };
  refreshBoards(updated.task.projectId);
  return { error: null, notice: null, projectId: updated.task.projectId, taskId: updated.task.id };
}

export async function transitionTaskAction(id: string, to: string): Promise<BoardActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const moved = await transitionBoardTask({ actor: gate.user, id, to });
  // Also on failure: someone else may have moved the task.
  refreshBoards(moved.ok ? moved.task.projectId : undefined);
  if (!moved.ok) return { error: moved.error, notice: null };
  return { error: null, notice: null, projectId: moved.task.projectId, taskId: moved.task.id };
}
