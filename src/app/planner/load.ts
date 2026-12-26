import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import {
  getPlannerBoard,
  listPlannerBoards,
  listPlannerInbox,
  listPlannerInvitees,
  listPlannerProjects,
  listRecentPlannerBoards,
  recordPlannerBoardView,
} from "@/lib/planner";

export function serializeBoard(board: {
  id: string;
  title: string;
  visibility: "private" | "shared";
  background: string;
  createdById: string;
  lastViewedAt: Date | null;
}) {
  return {
    ...board,
    lastViewedAt: board.lastViewedAt?.toISOString() ?? null,
  };
}

export async function loadPlannerBoardPage(boardId: string) {
  const user = await requireUser();
  if (!can(user, "usePlanner")) redirect("/clients");
  const board = await getPlannerBoard(user, boardId);
  if (!board) return null;
  await recordPlannerBoardView(user, boardId);
  const [boards, recent, inbox, projects, invitees] = await Promise.all([
    listPlannerBoards(user),
    listRecentPlannerBoards(user),
    listPlannerInbox(user),
    listPlannerProjects(),
    listPlannerInvitees(user),
  ]);
  return { user, board, boards, recent, inbox, projects, invitees };
}
