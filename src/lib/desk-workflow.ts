/** Desk ticket workflow metadata and allowed status transitions. */

export const DESK_TICKET_STATUSES = [
  "OPEN",
  "IN_PROGRESS",
  "AI_REVIEW",
  "HUMAN_QA",
  "CHANGES_REQUIRED",
  "COMPLETED",
  "ESCALATED_TO_TEAM_LEAD",
  "WAITING_FOR_CUSTOMER",
  "CUSTOMER_RESPONDED",
  "CANCELLED",
] as const;

export type DeskTicketStatus = (typeof DESK_TICKET_STATUSES)[number];

/** Closed tickets. A customer comment does not move them. */
export const DESK_TERMINAL_STATUSES = ["COMPLETED", "CANCELLED"] as const satisfies readonly DeskTicketStatus[];

export const DESK_TICKET_URGENCIES = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export type DeskTicketUrgency = (typeof DESK_TICKET_URGENCIES)[number];

export const DESK_TICKET_SOURCES = ["INTERNAL", "PORTAL"] as const;
export type DeskTicketSource = (typeof DESK_TICKET_SOURCES)[number];

export type DeskStatusMeta = {
  label: string;
  badgeClass: string;
};

export type DeskTransition = {
  to: DeskTicketStatus;
  label: string;
  /** Primary moves are the next steps of the basic workflow. */
  emphasis: "primary" | "secondary";
};

// Badges use palettes that `tokens.css` does not remap, so each theme picks its own shade.
export const deskStatusMeta: Record<DeskTicketStatus, DeskStatusMeta> = {
  OPEN: {
    label: "Open",
    badgeClass:
      "bg-gray-100 text-gray-800 ring-1 ring-gray-300 dark:bg-gray-400/15 dark:text-gray-100 dark:ring-gray-400/40",
  },
  IN_PROGRESS: {
    label: "In Progress",
    badgeClass:
      "bg-blue-50 text-blue-800 ring-1 ring-blue-300 dark:bg-blue-500/20 dark:text-blue-200 dark:ring-blue-400/40",
  },
  AI_REVIEW: {
    label: "AI Review",
    badgeClass:
      "bg-violet-50 text-violet-800 ring-1 ring-violet-300 dark:bg-violet-500/20 dark:text-violet-200 dark:ring-violet-400/40",
  },
  HUMAN_QA: {
    label: "Human QA",
    badgeClass:
      "bg-cyan-50 text-cyan-900 ring-1 ring-cyan-300 dark:bg-cyan-500/15 dark:text-cyan-200 dark:ring-cyan-400/40",
  },
  CHANGES_REQUIRED: {
    label: "Changes Required",
    badgeClass:
      "bg-orange-50 text-orange-900 ring-1 ring-orange-300 dark:bg-orange-500/15 dark:text-orange-200 dark:ring-orange-400/40",
  },
  COMPLETED: {
    label: "Completed",
    badgeClass:
      "bg-green-50 text-green-800 ring-1 ring-green-300 dark:bg-green-500/15 dark:text-green-200 dark:ring-green-400/40",
  },
  ESCALATED_TO_TEAM_LEAD: {
    label: "Escalated to Team Lead",
    badgeClass:
      "bg-red-50 text-red-800 ring-1 ring-red-300 dark:bg-red-500/20 dark:text-red-200 dark:ring-red-400/40",
  },
  WAITING_FOR_CUSTOMER: {
    label: "Waiting for Customer",
    badgeClass:
      "bg-yellow-50 text-yellow-900 ring-1 ring-yellow-400 dark:bg-yellow-500/15 dark:text-yellow-200 dark:ring-yellow-400/40",
  },
  CUSTOMER_RESPONDED: {
    label: "Customer Responded",
    badgeClass:
      "bg-fuchsia-50 text-fuchsia-800 ring-1 ring-fuchsia-300 dark:bg-fuchsia-500/20 dark:text-fuchsia-200 dark:ring-fuchsia-400/40",
  },
  CANCELLED: {
    label: "Cancelled",
    badgeClass:
      "bg-stone-100 text-stone-600 line-through ring-1 ring-stone-300 dark:bg-stone-500/15 dark:text-stone-300 dark:ring-stone-400/40",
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

function primary(to: DeskTicketStatus, label = deskStatusMeta[to].label): DeskTransition {
  return { to, label, emphasis: "primary" };
}

function secondary(to: DeskTicketStatus, label = deskStatusMeta[to].label): DeskTransition {
  return { to, label, emphasis: "secondary" };
}

const escalate = secondary("ESCALATED_TO_TEAM_LEAD");
const waitForCustomer = secondary("WAITING_FOR_CUSTOMER");
const cancel = secondary("CANCELLED", "Cancel");

export const deskTransitions: Record<DeskTicketStatus, readonly DeskTransition[]> = {
  OPEN: [primary("IN_PROGRESS"), escalate, waitForCustomer, cancel],
  IN_PROGRESS: [primary("AI_REVIEW"), escalate, waitForCustomer, cancel],
  AI_REVIEW: [primary("HUMAN_QA"), primary("CHANGES_REQUIRED"), escalate, waitForCustomer, cancel],
  HUMAN_QA: [primary("COMPLETED"), primary("CHANGES_REQUIRED"), escalate, waitForCustomer, cancel],
  CHANGES_REQUIRED: [primary("IN_PROGRESS"), escalate, waitForCustomer, cancel],
  COMPLETED: [primary("IN_PROGRESS", "Reopen")],
  ESCALATED_TO_TEAM_LEAD: [
    primary("IN_PROGRESS"),
    primary("AI_REVIEW"),
    primary("HUMAN_QA"),
    waitForCustomer,
    cancel,
  ],
  WAITING_FOR_CUSTOMER: [primary("IN_PROGRESS"), secondary("CUSTOMER_RESPONDED"), escalate, cancel],
  CUSTOMER_RESPONDED: [
    primary("IN_PROGRESS"),
    primary("AI_REVIEW"),
    primary("HUMAN_QA"),
    escalate,
    waitForCustomer,
    cancel,
  ],
  CANCELLED: [primary("OPEN", "Reopen")],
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
