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
import { gmailSignInConfigured, gmailUnconfiguredPreview } from "@/lib/planner-gmail-config";
import { listPlannerGmailAccounts, schedulePlannerGmailRefresh, syncUnsyncedPlannerGmail } from "@/lib/planner-gmail";
import { listActiveUsers } from "@/lib/users";
import type { PlannerGmailAccountRecord } from "@/lib/planner-gmail";
import type { PlannerInboxRecord } from "@/lib/planner";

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

export function serializeInbox(item: PlannerInboxRecord) {
  return {
    ...item,
    receivedAt: item.receivedAt?.toISOString() ?? null,
  };
}

export function serializeGmailAccount(account: PlannerGmailAccountRecord) {
  return {
    ...account,
    lastSyncedAt: account.lastSyncedAt?.toISOString() ?? null,
  };
}

export async function loadPlannerGmailState(user: { id: string; role: string }, gmailSetup?: string) {
  await syncUnsyncedPlannerGmail(user);
  schedulePlannerGmailRefresh(user);
  const accounts = await listPlannerGmailAccounts(user);
  const configured = gmailSignInConfigured() && !gmailUnconfiguredPreview(gmailSetup);
  return { gmailConfigured: configured, gmailAccounts: accounts.map(serializeGmailAccount) };
}

export async function loadPlannerBoardPage(boardId: string, gmailSetup?: string) {
  const user = await requireUser();
  if (!can(user, "usePlanner")) redirect("/clients");
  const board = await getPlannerBoard(user, boardId);
  if (!board) return null;
  await recordPlannerBoardView(user, boardId);
  const [boards, recent, inbox, projects, invitees, people, gmail] = await Promise.all([
    listPlannerBoards(user),
    listRecentPlannerBoards(user),
    listPlannerInbox(user),
    listPlannerProjects(),
    listPlannerInvitees(user),
    listActiveUsers(),
    loadPlannerGmailState(user, gmailSetup),
  ]);
  return {
    user,
    board,
    boards,
    recent,
    inbox,
    projects,
    invitees,
    people: people.map((person) => ({ id: person.id, name: person.name })),
    ...gmail,
  };
}
