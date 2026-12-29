/**
 * The personal Desk: active work assigned to one teammate, across project
 * to-dos and Support Queue tickets. Every read and write is scoped to that
 * user's assignment. Completed and Cancelled items are not listed.
 */
import {
  BOARD_TERMINAL_STATUSES,
  isBoardPriority,
  isBoardStatus,
  legacyStatusForBoardStatus,
  type BoardPriority,
  type BoardStatus,
} from "@/lib/board-workflow";
import { completedTrackedMs } from "@/lib/boards";
import { prisma } from "@/lib/db";
import { updateDeskTicket } from "@/lib/desk";
import {
  DESK_TERMINAL_STATUSES,
  deskTicketKey,
  isDeskTicketStatus,
  type DeskTicketStatus,
  type DeskTicketUrgency,
} from "@/lib/desk-workflow";
import { myDeskCopy } from "@/lib/my-desk-copy";

export type MyDeskTaskItem = {
  kind: "task";
  id: string;
  title: string;
  projectId: string;
  projectName: string;
  clientName: string | null;
  status: BoardStatus;
  priority: BoardPriority;
  inBacklog: boolean;
  trackedMs: number;
};

export type MyDeskTicketItem = {
  kind: "ticket";
  id: string;
  title: string;
  ticketKey: string;
  customerName: string | null;
  status: DeskTicketStatus;
  urgency: DeskTicketUrgency | null;
};

export type MyDeskItem = MyDeskTaskItem | MyDeskTicketItem;

/** Active items assigned to `userId`, most recently updated first. */
export async function listMyDeskItems(userId: string): Promise<MyDeskItem[]> {
  // Prisma drops an `undefined` filter, which would list everyone's work.
  if (!userId) return [];
  const [todos, tickets] = await Promise.all([
    prisma.todo.findMany({
      where: {
        archivedAt: null,
        boardStatus: { notIn: [...BOARD_TERMINAL_STATUSES] },
        project: { archivedAt: null },
        assignees: { some: { userId } },
      },
      select: {
        id: true,
        title: true,
        boardStatus: true,
        priority: true,
        inBacklog: true,
        updatedAt: true,
        project: { select: { id: true, name: true, client: { select: { name: true } } } },
        timeEntries: { select: { startedAt: true, endedAt: true } },
      },
    }),
    prisma.deskTicket.findMany({
      where: { assigneeId: userId, status: { notIn: [...DESK_TERMINAL_STATUSES] } },
      select: {
        id: true,
        ticketNumber: true,
        summary: true,
        status: true,
        urgency: true,
        updatedAt: true,
        customer: { select: { name: true, company: true } },
      },
    }),
  ]);

  const rows: Array<{ updatedAt: Date; item: MyDeskItem }> = [
    ...todos.map((todo) => ({
      updatedAt: todo.updatedAt,
      item: {
        kind: "task" as const,
        id: todo.id,
        title: todo.title,
        projectId: todo.project.id,
        projectName: todo.project.name,
        clientName: todo.project.client?.name ?? null,
        status: isBoardStatus(todo.boardStatus) ? todo.boardStatus : ("OPEN" as const),
        priority: isBoardPriority(todo.priority) ? todo.priority : ("MEDIUM" as const),
        inBacklog: todo.inBacklog,
        trackedMs: completedTrackedMs(todo.timeEntries),
      },
    })),
    ...tickets.map((ticket) => ({
      updatedAt: ticket.updatedAt,
      item: {
        kind: "ticket" as const,
        id: ticket.id,
        title: ticket.summary,
        ticketKey: deskTicketKey(ticket.ticketNumber),
        customerName: ticket.customer?.company || ticket.customer?.name || null,
        status: ticket.status,
        urgency: ticket.urgency,
      },
    })),
  ];

  return rows
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.item.id.localeCompare(b.item.id))
    .map((row) => row.item);
}

export type MyDeskStatusResult =
  | { ok: true; kind: "task"; projectId: string }
  | { ok: true; kind: "ticket"; ticketId: string }
  | { ok: false; error: string };

/**
 * Changes the status of one item assigned to `userId`. The arguments come from
 * the browser, so they are checked here rather than trusted as typed.
 */
export async function updateMyDeskStatus(input: {
  userId: string;
  kind: unknown;
  id: unknown;
  status: unknown;
}): Promise<MyDeskStatusResult> {
  const { userId, kind, id, status } = input;
  const notOnDesk = { ok: false as const, error: myDeskCopy.notOnDesk };
  if (!userId || typeof id !== "string" || !id) return notOnDesk;
  if (typeof status !== "string" || !isDeskTicketStatus(status)) {
    return { ok: false, error: myDeskCopy.invalidStatus };
  }

  if (kind === "task") {
    // Assignment is part of the write itself, so it cannot change between a check and the update.
    const updated = await prisma.todo.updateMany({
      where: {
        id,
        archivedAt: null,
        project: { archivedAt: null },
        assignees: { some: { userId } },
      },
      data: { boardStatus: status, status: legacyStatusForBoardStatus(status) },
    });
    if (updated.count !== 1) return notOnDesk;
    const todo = await prisma.todo.findUniqueOrThrow({ where: { id }, select: { projectId: true } });
    return { ok: true, kind, projectId: todo.projectId };
  }

  if (kind === "ticket") {
    const updated = await updateDeskTicket(id, { status }, { assigneeId: userId });
    if (!updated.ok) return updated.status === 404 ? notOnDesk : { ok: false, error: updated.error };
    return { ok: true, kind, ticketId: updated.ticket.id };
  }

  return notOnDesk;
}
