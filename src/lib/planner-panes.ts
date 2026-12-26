/** Pane ids the dock can toggle. `planner` is reserved for the Slice 2/3 calendar. */
export const plannerPaneIds = ["inbox", "board", "planner"] as const;
export type PlannerPaneId = (typeof plannerPaneIds)[number];

/** Slice 1 dock panes. The calendar Planner pane is not rendered yet. */
export const plannerSlice1Panes = ["inbox", "board"] as const;
export type PlannerSlice1PaneId = (typeof plannerSlice1Panes)[number];

export type PlannerPaneState = {
  inbox: boolean;
  board: boolean;
};

export const defaultPlannerPanes: PlannerPaneState = { inbox: false, board: true };

export const PLANNER_INBOX_WIDTH_DEFAULT = 312;
export const PLANNER_INBOX_WIDTH_MIN = 240;
export const PLANNER_INBOX_WIDTH_MAX = 520;
export const PLANNER_BOARD_WIDTH_MIN = 320;

export function plannerPaneStorageKey(userId: string) {
  return `ulixdesk-planner-panes:${userId}`;
}

export function plannerInboxWidthStorageKey(userId: string) {
  return `ulixdesk-planner-inbox-width:${userId}`;
}

export function clampPlannerInboxWidth(width: number, available = Number.POSITIVE_INFINITY) {
  const maxForBoard = Number.isFinite(available)
    ? Math.max(PLANNER_INBOX_WIDTH_MIN, available - PLANNER_BOARD_WIDTH_MIN)
    : PLANNER_INBOX_WIDTH_MAX;
  const max = Math.min(PLANNER_INBOX_WIDTH_MAX, maxForBoard);
  if (!Number.isFinite(width)) return PLANNER_INBOX_WIDTH_DEFAULT;
  return Math.min(max, Math.max(PLANNER_INBOX_WIDTH_MIN, Math.round(width)));
}

export function parsePlannerInboxWidth(raw: string | null) {
  if (!raw) return PLANNER_INBOX_WIDTH_DEFAULT;
  return clampPlannerInboxWidth(Number(raw));
}

export function parsePlannerPanes(raw: string | null): PlannerPaneState {
  if (!raw) return defaultPlannerPanes;
  try {
    const parsed = JSON.parse(raw) as Partial<PlannerPaneState>;
    const inbox = parsed.inbox === true;
    const board = parsed.board !== false;
    if (!inbox && !board) return { inbox: false, board: true };
    return { inbox, board };
  } catch {
    return defaultPlannerPanes;
  }
}
