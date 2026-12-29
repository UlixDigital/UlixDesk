/** Project board statuses reuse the ten Desk workflow statuses. */

import { DESK_TICKET_STATUSES, deskStatusMeta, type DeskTicketStatus } from "@/lib/desk-workflow";

export const BOARD_STATUSES = DESK_TICKET_STATUSES;
export type BoardStatus = DeskTicketStatus;

export const BOARD_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export type BoardPriority = (typeof BOARD_PRIORITIES)[number];

export const BOARD_TERMINAL_STATUSES = ["COMPLETED", "CANCELLED"] as const satisfies readonly BoardStatus[];

export const BOARD_PRIMARY_COLUMNS = [
  "OPEN",
  "IN_PROGRESS",
  "AI_REVIEW",
  "HUMAN_QA",
  "CHANGES_REQUIRED",
  "COMPLETED",
] as const satisfies readonly BoardStatus[];

export const BOARD_EXTRA_COLUMNS = [
  "ESCALATED_TO_TEAM_LEAD",
  "WAITING_FOR_CUSTOMER",
  "CUSTOMER_RESPONDED",
  "CANCELLED",
] as const satisfies readonly BoardStatus[];

export const boardStatusMeta = deskStatusMeta;

export const boardPriorityMeta: Record<BoardPriority, { label: string; badgeClass: string }> = {
  LOW: {
    label: "Low",
    badgeClass:
      "bg-slate-100 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-100 dark:text-slate-700 dark:ring-slate-300",
  },
  MEDIUM: {
    label: "Medium",
    badgeClass:
      "bg-primary-50 text-primary-800 ring-1 ring-primary-200 dark:bg-primary-50 dark:text-sky-200 dark:ring-primary-200",
  },
  HIGH: {
    label: "High",
    badgeClass:
      "bg-amber-50 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-50 dark:text-amber-300 dark:ring-amber-200",
  },
  URGENT: {
    label: "Urgent",
    badgeClass:
      "bg-rose-50 text-rose-800 ring-1 ring-rose-200 dark:bg-rose-50 dark:text-rose-400 dark:ring-rose-200",
  },
};

export function isBoardStatus(value: string): value is BoardStatus {
  return (BOARD_STATUSES as readonly string[]).includes(value);
}

export function isBoardPriority(value: string): value is BoardPriority {
  return (BOARD_PRIORITIES as readonly string[]).includes(value);
}

export function isTerminalBoardStatus(status: BoardStatus) {
  return status === "COMPLETED" || status === "CANCELLED";
}

/** Legacy Todo.status stays open/done so Timesheets and the extension keep working. */
export function legacyStatusForBoardStatus(status: BoardStatus): "open" | "done" {
  return isTerminalBoardStatus(status) ? "done" : "open";
}

/**
 * When the legacy open/done flag changes, keep boardStatus aligned.
 * Done becomes COMPLETED unless the task is already CANCELLED.
 * Reopening a terminal board status returns it to OPEN.
 */
export function boardStatusForLegacyStatus(legacy: "open" | "done", current: string): BoardStatus {
  const boardStatus = isBoardStatus(current) ? current : "OPEN";
  if (legacy === "done") return boardStatus === "CANCELLED" ? "CANCELLED" : "COMPLETED";
  return isTerminalBoardStatus(boardStatus) ? "OPEN" : boardStatus;
}

export type BoardSortableTask = {
  id: string;
  boardStatus: BoardStatus;
  updatedAt: Date | string;
};

/** Active tasks first (newest updated), then Completed and Cancelled. */
export function sortBoardListTasks<T extends BoardSortableTask>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    const aDone = isTerminalBoardStatus(a.boardStatus) ? 1 : 0;
    const bDone = isTerminalBoardStatus(b.boardStatus) ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    const aTime = new Date(a.updatedAt).getTime();
    const bTime = new Date(b.updatedAt).getTime();
    if (aTime !== bTime) return bTime - aTime;
    return a.id.localeCompare(b.id);
  });
}

export function boardStatusLabel(status: BoardStatus) {
  return boardStatusMeta[status].label;
}
