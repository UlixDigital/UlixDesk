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

export function plannerPaneStorageKey(userId: string) {
  return `ulixdesk-planner-panes:${userId}`;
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
