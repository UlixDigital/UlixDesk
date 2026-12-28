"use server";

import { revalidatePath } from "next/cache";
import { gateMutation } from "@/lib/auth";
import { gmailSyncedNotice, plannerCopy } from "@/lib/planner-copy";
import {
  archivePlannerList,
  createPlannerBoard,
  createPlannerCard,
  createPlannerInboxItem,
  createPlannerList,
  deletePlannerCard,
  deletePlannerInboxItem,
  invitePlannerBoardMember,
  movePlannerCard,
  movePlannerInboxItemToList,
  movePlannerList,
  recordPlannerBoardView,
  removePlannerBoardMember,
  renamePlannerList,
  updatePlannerBoard,
  setPlannerCardCompleted,
  updatePlannerCard,
  updatePlannerInboxItem,
} from "@/lib/planner";
import {
  disconnectPlannerGmailAccount,
  syncPlannerGmailAccount,
  syncPlannerGmailAccounts,
  updatePlannerGmailFilter,
} from "@/lib/planner-gmail";

export type PlannerActionState = { error: string | null; notice: string | null; boardId?: string };

function refreshPlanner() {
  revalidatePath("/planner", "layout");
}

async function actor() {
  const gate = await gateMutation();
  if (!gate.ok) return { ok: false as const, error: gate.error };
  return { ok: true as const, user: gate.user };
}

export async function createBoardAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const created = await createPlannerBoard({
    actor: gate.user,
    title: String(formData.get("title") ?? ""),
    visibility: String(formData.get("visibility") ?? "private"),
    background: String(formData.get("background") ?? ""),
  });
  if (!created.ok) return { error: created.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Board created.", boardId: created.board.id };
}

export async function updateBoardAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const updated = await updatePlannerBoard({
    actor: gate.user,
    boardId: String(formData.get("boardId") ?? ""),
    title: formData.has("title") ? String(formData.get("title") ?? "") : undefined,
    visibility: formData.has("visibility") ? String(formData.get("visibility") ?? "") : undefined,
    background: formData.has("background") ? String(formData.get("background") ?? "") : undefined,
  });
  if (!updated.ok) return { error: updated.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Saved.", boardId: updated.board.id };
}

export async function inviteMemberAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const invited = await invitePlannerBoardMember({
    actor: gate.user,
    boardId: String(formData.get("boardId") ?? ""),
    userId: String(formData.get("userId") ?? ""),
  });
  if (!invited.ok) return { error: invited.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Invited." };
}

export async function removeMemberAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const removed = await removePlannerBoardMember({
    actor: gate.user,
    boardId: String(formData.get("boardId") ?? ""),
    userId: String(formData.get("userId") ?? ""),
  });
  if (!removed.ok) return { error: removed.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Removed." };
}

export async function recordBoardViewAction(boardId: string) {
  const gate = await actor();
  if (!gate.ok) return;
  await recordPlannerBoardView(gate.user, boardId);
}

export async function createListAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const created = await createPlannerList({
    actor: gate.user,
    boardId: String(formData.get("boardId") ?? ""),
    title: String(formData.get("title") ?? ""),
    projectId: String(formData.get("projectId") ?? "") || null,
  });
  if (!created.ok) return { error: created.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "List added." };
}

export async function renameListAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const renamed = await renamePlannerList({
    actor: gate.user,
    listId: String(formData.get("listId") ?? ""),
    title: String(formData.get("title") ?? ""),
    projectId: String(formData.get("projectId") ?? "") || null,
  });
  if (!renamed.ok) return { error: renamed.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Saved." };
}

export async function moveListAction(listId: string, toIndex: number): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const moved = await movePlannerList({ actor: gate.user, listId, toIndex });
  if (!moved.ok) return { error: moved.error, notice: null };
  refreshPlanner();
  return { error: null, notice: null };
}

export async function archiveListAction(listId: string): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const archived = await archivePlannerList({ actor: gate.user, listId });
  if (!archived.ok) return { error: archived.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "List archived." };
}

export async function createCardAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const created = await createPlannerCard({
    actor: gate.user,
    listId: String(formData.get("listId") ?? ""),
    title: String(formData.get("title") ?? ""),
    shortDescription: String(formData.get("shortDescription") ?? ""),
  });
  if (!created.ok) return { error: created.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Card added." };
}

export async function updateCardAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const positionRaw = String(formData.get("position") ?? "");
  const updated = await updatePlannerCard({
    actor: gate.user,
    cardId: String(formData.get("cardId") ?? ""),
    title: String(formData.get("title") ?? ""),
    shortDescription: String(formData.get("shortDescription") ?? ""),
    listId: String(formData.get("listId") ?? "") || undefined,
    position: positionRaw === "" ? undefined : Number(positionRaw),
  });
  if (!updated.ok) return { error: updated.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Saved." };
}

export async function moveCardAction(
  cardId: string,
  toListId: string,
  toIndex: number,
): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const moved = await movePlannerCard({ actor: gate.user, cardId, toListId, toIndex });
  if (!moved.ok) return { error: moved.error, notice: null };
  refreshPlanner();
  return { error: null, notice: null };
}

export async function setCardCompleteAction(
  cardId: string,
  completed: boolean,
): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const updated = await setPlannerCardCompleted({ actor: gate.user, cardId, completed });
  if (!updated.ok) return { error: updated.error, notice: null };
  refreshPlanner();
  return { error: null, notice: null };
}

export async function deleteCardAction(cardId: string): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const deleted = await deletePlannerCard({ actor: gate.user, cardId });
  if (!deleted.ok) return { error: deleted.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Card deleted." };
}

export async function createInboxItemAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const created = await createPlannerInboxItem({
    actor: gate.user,
    title: String(formData.get("title") ?? ""),
    shortDescription: String(formData.get("shortDescription") ?? ""),
  });
  if (!created.ok) return { error: created.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Added to inbox." };
}

export async function updateInboxItemAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const updated = await updatePlannerInboxItem({
    actor: gate.user,
    itemId: String(formData.get("itemId") ?? ""),
    title: String(formData.get("title") ?? ""),
    shortDescription: String(formData.get("shortDescription") ?? ""),
  });
  if (!updated.ok) return { error: updated.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Saved." };
}

export async function deleteInboxItemAction(itemId: string): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const deleted = await deletePlannerInboxItem({ actor: gate.user, itemId });
  if (!deleted.ok) return { error: deleted.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Deleted." };
}

export async function moveInboxItemAction(itemId: string, listId: string): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const moved = await movePlannerInboxItemToList({ actor: gate.user, itemId, listId });
  if (!moved.ok) return { error: moved.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Moved to board." };
}

export async function plannerActionError() {
  return plannerCopy.saveFailed;
}

export async function syncGmailInboxAction(accountId?: string): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const synced = accountId
    ? await syncPlannerGmailAccount({ actor: gate.user, accountId })
    : await syncPlannerGmailAccounts(gate.user);
  if (!synced.ok) return { error: synced.error, notice: null };
  refreshPlanner();
  return { error: null, notice: gmailSyncedNotice(synced.imported) };
}

export async function updateGmailFilterAction(formData: FormData): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const updated = await updatePlannerGmailFilter({
    actor: gate.user,
    accountId: String(formData.get("accountId") ?? ""),
    filterMode: String(formData.get("filterMode") ?? ""),
    filterLabel: String(formData.get("filterLabel") ?? ""),
  });
  if (!updated.ok) return { error: updated.error, notice: null };
  refreshPlanner();
  return { error: null, notice: plannerCopy.gmailSaved };
}

export async function disconnectGmailAccountAction(accountId: string): Promise<PlannerActionState> {
  const gate = await actor();
  if (!gate.ok) return { error: gate.error, notice: null };
  const disconnected = await disconnectPlannerGmailAccount({ actor: gate.user, accountId });
  if (!disconnected.ok) return { error: disconnected.error, notice: null };
  refreshPlanner();
  return { error: null, notice: "Gmail account disconnected." };
}
