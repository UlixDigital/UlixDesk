/** Desk ticket workflow metadata and Slice 1 transitions. */

export const DESK_TICKET_STATUSES = [
  "WAITING_TO_START",
  "TASK_IN_PROGRESS",
  "ON_HOLD",
  "CHANGES_REQUIRED",
  "SUPPORT_NEEDED_FROM_TEAM_LEAD",
  "UNDER_REVIEW",
  "COMPLETED_BY_DEV_TEAM",
  "AI_REVIEW",
  "WAITING_FOR_CUSTOMER",
  "CUSTOMER_RESPONDED",
  "CANCELLED",
  "DONE",
] as const;

export type DeskTicketStatus = (typeof DESK_TICKET_STATUSES)[number];

export const DESK_TICKET_URGENCIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type DeskTicketUrgency = (typeof DESK_TICKET_URGENCIES)[number];

export const DESK_TICKET_SOURCES = ["INTERNAL", "PORTAL"] as const;
export type DeskTicketSource = (typeof DESK_TICKET_SOURCES)[number];

export type DeskStatusCategory = "todo" | "in_progress" | "waiting" | "done" | "cancelled";

export type DeskStatusMeta = {
  status: DeskTicketStatus;
  label: string;
  category: DeskStatusCategory;
  badgeClass: string;
};

export type DeskTransition = {
  to: DeskTicketStatus;
  label: string;
};

export const deskStatusMeta: Record<DeskTicketStatus, DeskStatusMeta> = {
  WAITING_TO_START: {
    status: "WAITING_TO_START",
    label: "Waiting to Start",
    category: "todo",
    badgeClass:
      "bg-slate-100 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-100 dark:text-slate-700 dark:ring-slate-300",
  },
  TASK_IN_PROGRESS: {
    status: "TASK_IN_PROGRESS",
    label: "Task in Progress",
    category: "in_progress",
    badgeClass:
      "bg-primary-50 text-primary-800 ring-1 ring-primary-200 dark:bg-primary-50 dark:text-sky-200 dark:ring-primary-200",
  },
  ON_HOLD: {
    status: "ON_HOLD",
    label: "On Hold",
    category: "waiting",
    badgeClass:
      "bg-amber-50 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-50 dark:text-amber-300 dark:ring-amber-200",
  },
  CHANGES_REQUIRED: {
    status: "CHANGES_REQUIRED",
    label: "Changes Required",
    category: "in_progress",
    badgeClass:
      "bg-amber-50 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-50 dark:text-amber-300 dark:ring-amber-200",
  },
  SUPPORT_NEEDED_FROM_TEAM_LEAD: {
    status: "SUPPORT_NEEDED_FROM_TEAM_LEAD",
    label: "Support Needed from Team Lead",
    category: "waiting",
    badgeClass:
      "bg-amber-50 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-50 dark:text-amber-300 dark:ring-amber-200",
  },
  UNDER_REVIEW: {
    status: "UNDER_REVIEW",
    label: "Under Review",
    category: "in_progress",
    badgeClass:
      "bg-primary-50 text-primary-800 ring-1 ring-primary-200 dark:bg-primary-50 dark:text-sky-200 dark:ring-primary-200",
  },
  COMPLETED_BY_DEV_TEAM: {
    status: "COMPLETED_BY_DEV_TEAM",
    label: "Completed by Dev Team",
    category: "in_progress",
    badgeClass:
      "bg-teal-50 text-teal-900 ring-1 ring-teal-200 dark:bg-teal-50 dark:text-teal-200 dark:ring-teal-200",
  },
  AI_REVIEW: {
    status: "AI_REVIEW",
    label: "AI Review",
    category: "in_progress",
    badgeClass:
      "bg-primary-50 text-primary-800 ring-1 ring-primary-200 dark:bg-primary-50 dark:text-sky-200 dark:ring-primary-200",
  },
  WAITING_FOR_CUSTOMER: {
    status: "WAITING_FOR_CUSTOMER",
    label: "Waiting for Customer",
    category: "waiting",
    badgeClass:
      "bg-amber-50 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-50 dark:text-amber-300 dark:ring-amber-200",
  },
  CUSTOMER_RESPONDED: {
    status: "CUSTOMER_RESPONDED",
    label: "Customer Responded",
    category: "in_progress",
    badgeClass:
      "bg-primary-50 text-primary-800 ring-1 ring-primary-200 dark:bg-primary-50 dark:text-sky-200 dark:ring-primary-200",
  },
  CANCELLED: {
    status: "CANCELLED",
    label: "Cancelled",
    category: "cancelled",
    badgeClass:
      "bg-rose-50 text-rose-800 ring-1 ring-rose-200 dark:bg-rose-50 dark:text-rose-400 dark:ring-rose-200",
  },
  DONE: {
    status: "DONE",
    label: "Done",
    category: "done",
    badgeClass:
      "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200 dark:bg-emerald-50 dark:text-emerald-300 dark:ring-emerald-200",
  },
};

export const deskUrgencyMeta: Record<
  DeskTicketUrgency,
  { label: string; badgeClass: string }
> = {
  CRITICAL: {
    label: "Critical",
    badgeClass:
      "bg-rose-50 text-rose-800 ring-1 ring-rose-200 dark:bg-rose-50 dark:text-rose-400 dark:ring-rose-200",
  },
  HIGH: {
    label: "High",
    badgeClass:
      "bg-amber-50 text-amber-900 ring-1 ring-amber-200 dark:bg-amber-50 dark:text-amber-300 dark:ring-amber-200",
  },
  MEDIUM: {
    label: "Medium",
    badgeClass:
      "bg-primary-50 text-primary-800 ring-1 ring-primary-200 dark:bg-primary-50 dark:text-sky-200 dark:ring-primary-200",
  },
  LOW: {
    label: "Low",
    badgeClass:
      "bg-slate-100 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-100 dark:text-slate-700 dark:ring-slate-300",
  },
};

/**
 * Slice 1 wired transitions. Empty arrays keep Slice 2 statuses in the map
 * so later work can add edges without restructuring callers.
 */
export const deskTransitions: Record<DeskTicketStatus, readonly DeskTransition[]> = {
  WAITING_TO_START: [
    { to: "TASK_IN_PROGRESS", label: "Start Task" },
    { to: "ON_HOLD", label: "Put on Hold" },
    { to: "WAITING_FOR_CUSTOMER", label: "Waiting for Customer" },
    { to: "CANCELLED", label: "Cancel" },
  ],
  TASK_IN_PROGRESS: [
    { to: "COMPLETED_BY_DEV_TEAM", label: "Completed by Dev Team" },
    { to: "ON_HOLD", label: "Put on Hold" },
    { to: "CHANGES_REQUIRED", label: "Changes Required" },
    { to: "WAITING_FOR_CUSTOMER", label: "Waiting for Customer" },
    { to: "CANCELLED", label: "Cancel" },
  ],
  ON_HOLD: [
    { to: "WAITING_TO_START", label: "Move to Waiting to Start" },
    { to: "TASK_IN_PROGRESS", label: "Resume Task" },
    { to: "WAITING_FOR_CUSTOMER", label: "Waiting for Customer" },
    { to: "CANCELLED", label: "Cancel" },
  ],
  CHANGES_REQUIRED: [
    { to: "TASK_IN_PROGRESS", label: "Resume Task" },
    { to: "ON_HOLD", label: "Put on Hold" },
    { to: "WAITING_FOR_CUSTOMER", label: "Waiting for Customer" },
    { to: "CANCELLED", label: "Cancel" },
  ],
  COMPLETED_BY_DEV_TEAM: [
    { to: "DONE", label: "Completed & Closed" },
    { to: "CHANGES_REQUIRED", label: "Changes Required" },
    { to: "TASK_IN_PROGRESS", label: "Reopen Task" },
  ],
  DONE: [{ to: "TASK_IN_PROGRESS", label: "Reopen Task" }],
  CANCELLED: [{ to: "WAITING_TO_START", label: "Reopen Ticket" }],
  SUPPORT_NEEDED_FROM_TEAM_LEAD: [],
  UNDER_REVIEW: [],
  AI_REVIEW: [],
  WAITING_FOR_CUSTOMER: [
    { to: "TASK_IN_PROGRESS", label: "Resume Task" },
    { to: "CANCELLED", label: "Cancel" },
  ],
  CUSTOMER_RESPONDED: [
    { to: "TASK_IN_PROGRESS", label: "Resume Task" },
    { to: "WAITING_FOR_CUSTOMER", label: "Waiting for Customer" },
    { to: "CANCELLED", label: "Cancel" },
  ],
};

export function isDeskTicketStatus(value: string): value is DeskTicketStatus {
  return (DESK_TICKET_STATUSES as readonly string[]).includes(value);
}

export function isDeskTicketUrgency(value: string): value is DeskTicketUrgency {
  return (DESK_TICKET_URGENCIES as readonly string[]).includes(value);
}

export function deskStatusLabel(status: DeskTicketStatus) {
  return deskStatusMeta[status].label;
}

export function allowedDeskTransitions(status: DeskTicketStatus) {
  return deskTransitions[status];
}

export function canTransitionDeskTicket(from: DeskTicketStatus, to: DeskTicketStatus) {
  return deskTransitions[from].some((transition) => transition.to === to);
}

export function deskTicketKey(ticketNumber: number) {
  return `DESK-${ticketNumber}`;
}

export function parseDeskTicketKey(value: string) {
  const match = /^DESK-(\d+)$/i.exec(value.trim());
  if (!match) return null;
  const ticketNumber = Number(match[1]);
  if (!Number.isInteger(ticketNumber) || ticketNumber < 1) return null;
  return ticketNumber;
}
