export type PlannerActor = { id: string; role: string };

export type PlannerBoardAccess = {
  createdById: string;
  visibility: string;
  archivedAt: Date | null;
  members: Array<{ userId: string }>;
};

/**
 * Private boards are creator-only. Shared boards are creator plus invited
 * members. Role never grants access: owners and admins stay out unless they
 * created the board or were invited.
 */
export function canAccessPlannerBoard(actor: PlannerActor, board: PlannerBoardAccess) {
  if (board.archivedAt) return false;
  if (board.createdById === actor.id) return true;
  if (board.visibility !== "shared") return false;
  return board.members.some((member) => member.userId === actor.id);
}

export function canManagePlannerBoard(actor: PlannerActor, board: { createdById: string; archivedAt: Date | null }) {
  return !board.archivedAt && board.createdById === actor.id;
}

export function plannerBoardListWhere(actor: PlannerActor) {
  return {
    archivedAt: null,
    OR: [
      { createdById: actor.id },
      { visibility: "shared", members: { some: { userId: actor.id } } },
    ],
  };
}
