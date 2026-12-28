import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  canAccessPlannerBoard,
  canManagePlannerBoard,
  plannerBoardListWhere,
  type PlannerActor,
} from "@/lib/planner-access";
import { PLANNER_DEFAULT_BACKGROUND } from "@/lib/planner-backgrounds";
import { PLANNER_LIST_TITLE_MAX, plannerCopy } from "@/lib/planner-copy";
import { plannerGmailCardText } from "@/lib/planner-gmail";
import { GMAIL_SOURCE } from "@/lib/planner-gmail-config";
import { gmailAccountDomain } from "@/lib/planner-gmail-query";
import {
  validateBackground,
  validateBoardTitle,
  validateCardTitle,
  validateDescription,
  validateListTitle,
  validateVisibility,
  type PlannerVisibility,
} from "@/lib/planner-validation";

export type PlannerResult<T> = { ok: true } & T | { ok: false; error: string };

export type PlannerProjectOption = { id: string; name: string };

export type PlannerMemberOption = { id: string; name: string; email: string; role: string };

export type PlannerCardRecord = {
  id: string;
  listId: string;
  title: string;
  headline: string | null;
  projectId: string | null;
  projectName: string | null;
  shortDescription: string | null;
  position: number;
  completed: boolean;
  source: string | null;
  sender: string | null;
  receivedAt: string | null;
  externalUrl: string | null;
  accountDomain: string | null;
};

export type PlannerListRecord = {
  id: string;
  boardId: string;
  title: string;
  projectId: string | null;
  projectName: string | null;
  position: number;
  cards: PlannerCardRecord[];
};

export type PlannerBoardSummary = {
  id: string;
  title: string;
  visibility: PlannerVisibility;
  background: string;
  createdById: string;
  lastViewedAt: Date | null;
};

export type PlannerBoardDetail = PlannerBoardSummary & {
  members: PlannerMemberOption[];
  lists: PlannerListRecord[];
};

export type PlannerInboxRecord = {
  id: string;
  title: string;
  headline: string | null;
  projectId: string | null;
  projectName: string | null;
  shortDescription: string | null;
  position: number;
  source: string | null;
  externalId: string | null;
  sender: string | null;
  receivedAt: Date | null;
  externalUrl: string | null;
  accountEmail: string | null;
  accountDomain: string | null;
};

const boardAccessInclude = {
  members: { select: { userId: true } },
} as const;

function visibilityOf(value: string): PlannerVisibility {
  return value === "shared" ? "shared" : "private";
}

function displayHeadline(headline: string | null, projectName: string | null) {
  if (projectName) return projectName;
  return headline;
}

async function loadBoardAccess(boardId: string) {
  return prisma.plannerBoard.findUnique({
    where: { id: boardId },
    include: boardAccessInclude,
  });
}

async function requireBoardAccess(actor: PlannerActor, boardId: string) {
  const board = await loadBoardAccess(boardId);
  if (!board || !canAccessPlannerBoard(actor, board)) {
    return { ok: false as const, error: plannerCopy.denied };
  }
  return { ok: true as const, board };
}

async function requireBoardCreator(actor: PlannerActor, boardId: string) {
  const board = await loadBoardAccess(boardId);
  if (!board || board.archivedAt) return { ok: false as const, error: plannerCopy.notFound };
  if (!canManagePlannerBoard(actor, board)) return { ok: false as const, error: plannerCopy.creatorOnly };
  return { ok: true as const, board };
}

async function resolveListHeadline(title: string, projectId: string | null | undefined) {
  const id = projectId?.trim() || null;
  if (id) {
    const project = await prisma.project.findFirst({
      where: { id, archivedAt: null },
      select: { id: true, name: true },
    });
    if (project) {
      const stored = project.name.trim().slice(0, PLANNER_LIST_TITLE_MAX) || project.name.trim();
      const fallback = validateListTitle(stored);
      if (!fallback.ok) return fallback;
      return { ok: true as const, title: fallback.title, projectId: project.id };
    }
  }
  const validated = validateListTitle(title);
  if (!validated.ok) return validated;
  return { ok: true as const, title: validated.title, projectId: null };
}

function toList(list: {
  id: string;
  boardId: string;
  title: string;
  projectId: string | null;
  position: number;
  project: { name: string; archivedAt: Date | null } | null;
  cards: PlannerCardRecord[];
}): PlannerListRecord {
  const projectName = list.project && !list.project.archivedAt ? list.project.name : null;
  return {
    id: list.id,
    boardId: list.boardId,
    title: list.title,
    projectId: projectName ? list.projectId : null,
    projectName,
    position: list.position,
    cards: list.cards,
  };
}

function toCard(row: {
  id: string;
  listId: string;
  title: string;
  headline: string | null;
  projectId: string | null;
  shortDescription: string | null;
  position: number;
  completed: boolean;
  source: string | null;
  sender: string | null;
  receivedAt: Date | null;
  externalUrl: string | null;
  accountEmail: string | null;
  project: { name: string } | null;
}): PlannerCardRecord {
  return {
    id: row.id,
    listId: row.listId,
    title: row.title,
    headline: displayHeadline(row.headline, row.project?.name ?? null),
    projectId: row.projectId,
    projectName: row.project?.name ?? null,
    shortDescription: row.shortDescription,
    position: row.position,
    completed: row.completed,
    source: row.source,
    sender: row.sender,
    receivedAt: row.receivedAt?.toISOString() ?? null,
    externalUrl: row.externalUrl,
    accountDomain: row.accountEmail ? gmailAccountDomain(row.accountEmail) : null,
  };
}

async function nextListPosition(boardId: string) {
  const last = await prisma.plannerList.findFirst({
    where: { boardId, archivedAt: null },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  return (last?.position ?? -1) + 1;
}

async function nextCardPosition(listId: string) {
  const last = await prisma.plannerCard.findFirst({
    where: { listId, archivedAt: null },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  return (last?.position ?? -1) + 1;
}

async function nextInboxPosition(userId: string) {
  const last = await prisma.plannerInboxItem.findFirst({
    where: { userId },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  return (last?.position ?? -1) + 1;
}

async function reindexCards(tx: Prisma.TransactionClient, listId: string) {
  const cards = await tx.plannerCard.findMany({
    where: { listId, archivedAt: null },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  for (const [index, card] of cards.entries()) {
    await tx.plannerCard.update({ where: { id: card.id }, data: { position: index } });
  }
}

async function reindexLists(tx: Prisma.TransactionClient, boardId: string) {
  const lists = await tx.plannerList.findMany({
    where: { boardId, archivedAt: null },
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  for (const [index, list] of lists.entries()) {
    await tx.plannerList.update({ where: { id: list.id }, data: { position: index } });
  }
}

export async function listPlannerProjects(): Promise<PlannerProjectOption[]> {
  return prisma.project.findMany({
    where: { archivedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function listPlannerInvitees(actor: PlannerActor): Promise<PlannerMemberOption[]> {
  return prisma.user.findMany({
    where: { deactivatedAt: null, id: { not: actor.id } },
    orderBy: [{ name: "asc" }, { email: "asc" }],
    select: { id: true, name: true, email: true, role: true },
  });
}

export async function listPlannerBoards(actor: PlannerActor): Promise<PlannerBoardSummary[]> {
  const rows = await prisma.plannerBoard.findMany({
    where: plannerBoardListWhere(actor),
    orderBy: { updatedAt: "desc" },
    include: {
      views: { where: { userId: actor.id }, select: { lastViewedAt: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    visibility: visibilityOf(row.visibility),
    background: row.background,
    createdById: row.createdById,
    lastViewedAt: row.views[0]?.lastViewedAt ?? null,
  }));
}

export async function listRecentPlannerBoards(actor: PlannerActor, limit = 6): Promise<PlannerBoardSummary[]> {
  const boards = await listPlannerBoards(actor);
  return boards
    .filter((board) => board.lastViewedAt)
    .sort((a, b) => (b.lastViewedAt?.getTime() ?? 0) - (a.lastViewedAt?.getTime() ?? 0))
    .slice(0, limit);
}

export async function recordPlannerBoardView(actor: PlannerActor, boardId: string) {
  const access = await requireBoardAccess(actor, boardId);
  if (!access.ok) return access;
  await prisma.plannerBoardView.upsert({
    where: { userId_boardId: { userId: actor.id, boardId } },
    update: { lastViewedAt: new Date() },
    create: { userId: actor.id, boardId, lastViewedAt: new Date() },
  });
  return { ok: true as const };
}

export async function getPlannerBoard(actor: PlannerActor, boardId: string): Promise<PlannerBoardDetail | null> {
  const row = await prisma.plannerBoard.findUnique({
    where: { id: boardId },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, email: true, role: true, deactivatedAt: true } } },
      },
      lists: {
        where: { archivedAt: null },
        orderBy: { position: "asc" },
        include: {
          project: { select: { name: true, archivedAt: true } },
          cards: {
            where: { archivedAt: null },
            orderBy: { position: "asc" },
            include: { project: { select: { name: true } } },
          },
        },
      },
      views: { where: { userId: actor.id }, select: { lastViewedAt: true } },
    },
  });
  if (!row || !canAccessPlannerBoard(actor, { ...row, members: row.members })) return null;
  return {
    id: row.id,
    title: row.title,
    visibility: visibilityOf(row.visibility),
    background: row.background,
    createdById: row.createdById,
    lastViewedAt: row.views[0]?.lastViewedAt ?? null,
    members: row.members
      .filter((member) => !member.user.deactivatedAt)
      .map((member) => ({
        id: member.user.id,
        name: member.user.name,
        email: member.user.email,
        role: member.user.role,
      })),
    lists: row.lists.map((list) =>
      toList({
        ...list,
        cards: list.cards.map(toCard),
      }),
    ),
  };
}

export async function createPlannerBoard(input: {
  actor: PlannerActor;
  title: string;
  visibility?: string;
  background?: string;
}): Promise<PlannerResult<{ board: PlannerBoardSummary }>> {
  const title = validateBoardTitle(input.title);
  if (!title.ok) return title;
  const visibility = validateVisibility(input.visibility ?? "private");
  if (!visibility.ok) return visibility;
  const background = validateBackground(input.background ?? PLANNER_DEFAULT_BACKGROUND);
  if (!background.ok) return background;
  const created = await prisma.plannerBoard.create({
    data: {
      title: title.title,
      visibility: visibility.visibility,
      background: background.background,
      createdById: input.actor.id,
    },
  });
  await prisma.plannerBoardView.create({
    data: { userId: input.actor.id, boardId: created.id },
  });
  return {
    ok: true,
    board: {
      id: created.id,
      title: created.title,
      visibility: visibilityOf(created.visibility),
      background: created.background,
      createdById: created.createdById,
      lastViewedAt: new Date(),
    },
  };
}

export async function updatePlannerBoard(input: {
  actor: PlannerActor;
  boardId: string;
  title?: string;
  visibility?: string;
  background?: string;
}): Promise<PlannerResult<{ board: PlannerBoardSummary }>> {
  const access = await requireBoardAccess(input.actor, input.boardId);
  if (!access.ok) return access;
  const data: Prisma.PlannerBoardUpdateInput = {};
  if (input.title !== undefined) {
    const title = validateBoardTitle(input.title);
    if (!title.ok) return title;
    data.title = title.title;
  }
  if (input.background !== undefined) {
    const background = validateBackground(input.background);
    if (!background.ok) return background;
    data.background = background.background;
  }
  if (input.visibility !== undefined) {
    if (!canManagePlannerBoard(input.actor, access.board)) {
      return { ok: false, error: plannerCopy.creatorOnly };
    }
    const visibility = validateVisibility(input.visibility);
    if (!visibility.ok) return visibility;
    data.visibility = visibility.visibility;
  }
  const updated = await prisma.$transaction(async (tx) => {
    const board = await tx.plannerBoard.update({ where: { id: input.boardId }, data });
    if (input.visibility === "private") {
      await tx.plannerBoardMember.deleteMany({ where: { boardId: input.boardId } });
    }
    return board;
  });
  return {
    ok: true,
    board: {
      id: updated.id,
      title: updated.title,
      visibility: visibilityOf(updated.visibility),
      background: updated.background,
      createdById: updated.createdById,
      lastViewedAt: null,
    },
  };
}

export async function invitePlannerBoardMember(input: {
  actor: PlannerActor;
  boardId: string;
  userId: string;
}): Promise<PlannerResult<{ invited: true }>> {
  const creator = await requireBoardCreator(input.actor, input.boardId);
  if (!creator.ok) return creator;
  if (input.userId === input.actor.id) return { ok: false, error: plannerCopy.memberMissing };
  const user = await prisma.user.findFirst({
    where: { id: input.userId, deactivatedAt: null },
    select: { id: true },
  });
  if (!user) return { ok: false, error: plannerCopy.memberMissing };
  await prisma.$transaction(async (tx) => {
    await tx.plannerBoard.update({
      where: { id: input.boardId },
      data: { visibility: "shared" },
    });
    await tx.plannerBoardMember.upsert({
      where: { boardId_userId: { boardId: input.boardId, userId: input.userId } },
      update: {},
      create: { boardId: input.boardId, userId: input.userId },
    });
  });
  return { ok: true, invited: true };
}

export async function removePlannerBoardMember(input: {
  actor: PlannerActor;
  boardId: string;
  userId: string;
}): Promise<PlannerResult<{ removed: true }>> {
  const creator = await requireBoardCreator(input.actor, input.boardId);
  if (!creator.ok) return creator;
  await prisma.plannerBoardMember.deleteMany({
    where: { boardId: input.boardId, userId: input.userId },
  });
  return { ok: true, removed: true };
}

export async function createPlannerList(input: {
  actor: PlannerActor;
  boardId: string;
  title: string;
  projectId?: string | null;
}): Promise<PlannerResult<{ list: PlannerListRecord }>> {
  const access = await requireBoardAccess(input.actor, input.boardId);
  if (!access.ok) return access;
  const headline = await resolveListHeadline(input.title, input.projectId);
  if (!headline.ok) return headline;
  const created = await prisma.plannerList.create({
    data: {
      boardId: input.boardId,
      title: headline.title,
      projectId: headline.projectId,
      position: await nextListPosition(input.boardId),
    },
    include: { project: { select: { name: true, archivedAt: true } } },
  });
  return {
    ok: true,
    list: toList({ ...created, cards: [] }),
  };
}

export async function renamePlannerList(input: {
  actor: PlannerActor;
  listId: string;
  title: string;
  projectId?: string | null;
}): Promise<PlannerResult<{ listId: string }>> {
  const list = await prisma.plannerList.findUnique({ where: { id: input.listId } });
  if (!list || list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, list.boardId);
  if (!access.ok) return access;
  const headline = await resolveListHeadline(input.title, input.projectId);
  if (!headline.ok) return headline;
  await prisma.plannerList.update({
    where: { id: list.id },
    data: { title: headline.title, projectId: headline.projectId },
  });
  return { ok: true, listId: list.id };
}

export async function archivePlannerList(input: {
  actor: PlannerActor;
  listId: string;
}): Promise<PlannerResult<{ listId: string }>> {
  const list = await prisma.plannerList.findUnique({ where: { id: input.listId } });
  if (!list || list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, list.boardId);
  if (!access.ok) return access;
  await prisma.$transaction(async (tx) => {
    await tx.plannerList.update({ where: { id: list.id }, data: { archivedAt: new Date() } });
    await reindexLists(tx, list.boardId);
  });
  return { ok: true, listId: list.id };
}

export async function movePlannerList(input: {
  actor: PlannerActor;
  listId: string;
  toIndex: number;
}): Promise<PlannerResult<{ listId: string }>> {
  const list = await prisma.plannerList.findUnique({ where: { id: input.listId } });
  if (!list || list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, list.boardId);
  if (!access.ok) return access;
  await prisma.$transaction(async (tx) => {
    const lists = await tx.plannerList.findMany({
      where: { boardId: list.boardId, archivedAt: null },
      orderBy: { position: "asc" },
      select: { id: true },
    });
    const from = lists.findIndex((row) => row.id === list.id);
    if (from < 0) return;
    const next = lists.filter((row) => row.id !== list.id);
    const index = Math.max(0, Math.min(input.toIndex, next.length));
    next.splice(index, 0, { id: list.id });
    for (const [position, row] of next.entries()) {
      await tx.plannerList.update({ where: { id: row.id }, data: { position } });
    }
  });
  return { ok: true, listId: list.id };
}

async function parseCardFields(input: {
  title: string;
  shortDescription?: string | null;
}) {
  const title = validateCardTitle(input.title);
  if (!title.ok) return title;
  const shortDescription = validateDescription(input.shortDescription);
  if (!shortDescription.ok) return shortDescription;
  return {
    ok: true as const,
    title: title.title,
    shortDescription: shortDescription.shortDescription,
  };
}

export async function createPlannerCard(input: {
  actor: PlannerActor;
  listId: string;
  title: string;
  shortDescription?: string | null;
}): Promise<PlannerResult<{ card: PlannerCardRecord }>> {
  const list = await prisma.plannerList.findUnique({ where: { id: input.listId } });
  if (!list || list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, list.boardId);
  if (!access.ok) return access;
  const fields = await parseCardFields(input);
  if (!fields.ok) return fields;
  const created = await prisma.plannerCard.create({
    data: {
      listId: list.id,
      title: fields.title,
      shortDescription: fields.shortDescription,
      position: await nextCardPosition(list.id),
      createdById: input.actor.id,
    },
    include: { project: { select: { name: true } } },
  });
  return { ok: true, card: toCard(created) };
}

export async function updatePlannerCard(input: {
  actor: PlannerActor;
  cardId: string;
  title: string;
  shortDescription?: string | null;
  listId?: string;
  position?: number;
}): Promise<PlannerResult<{ card: PlannerCardRecord }>> {
  const card = await prisma.plannerCard.findUnique({
    where: { id: input.cardId },
    include: { list: true },
  });
  if (!card || card.archivedAt || card.list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, card.list.boardId);
  if (!access.ok) return access;
  const fields = await parseCardFields(input);
  if (!fields.ok) return fields;
  const targetListId = input.listId ?? card.listId;
  if (targetListId !== card.listId) {
    const target = await prisma.plannerList.findUnique({ where: { id: targetListId } });
    if (!target || target.archivedAt || target.boardId !== card.list.boardId) {
      return { ok: false, error: plannerCopy.notFound };
    }
  }
  const updated = await prisma.$transaction(async (tx) => {
    await tx.plannerCard.update({
      where: { id: card.id },
      data: {
        title: fields.title,
        shortDescription: fields.shortDescription,
        listId: targetListId,
      },
    });
    if (targetListId !== card.listId || input.position !== undefined) {
      const siblings = await tx.plannerCard.findMany({
        where: { listId: targetListId, archivedAt: null, id: { not: card.id } },
        orderBy: { position: "asc" },
        select: { id: true },
      });
      const index = Math.max(0, Math.min(input.position ?? siblings.length, siblings.length));
      siblings.splice(index, 0, { id: card.id });
      for (const [position, row] of siblings.entries()) {
        await tx.plannerCard.update({ where: { id: row.id }, data: { position, listId: targetListId } });
      }
      if (targetListId !== card.listId) await reindexCards(tx, card.listId);
    }
    return tx.plannerCard.findUniqueOrThrow({
      where: { id: card.id },
      include: { project: { select: { name: true } } },
    });
  });
  return { ok: true, card: toCard(updated) };
}

export async function setPlannerCardCompleted(input: {
  actor: PlannerActor;
  cardId: string;
  completed: boolean;
}): Promise<PlannerResult<{ card: PlannerCardRecord }>> {
  const card = await prisma.plannerCard.findUnique({
    where: { id: input.cardId },
    include: { list: true },
  });
  if (!card || card.archivedAt || card.list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, card.list.boardId);
  if (!access.ok) return access;
  const updated = await prisma.plannerCard.update({
    where: { id: card.id },
    data: {
      completed: input.completed,
      completedAt: input.completed ? new Date() : null,
    },
    include: { project: { select: { name: true } } },
  });
  return { ok: true, card: toCard(updated) };
}

export async function movePlannerCard(input: {
  actor: PlannerActor;
  cardId: string;
  toListId: string;
  toIndex: number;
}): Promise<PlannerResult<{ cardId: string }>> {
  const card = await prisma.plannerCard.findUnique({
    where: { id: input.cardId },
    include: { list: true },
  });
  if (!card || card.archivedAt || card.list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, card.list.boardId);
  if (!access.ok) return access;
  const target = await prisma.plannerList.findUnique({ where: { id: input.toListId } });
  if (!target || target.archivedAt || target.boardId !== card.list.boardId) {
    return { ok: false, error: plannerCopy.notFound };
  }
  await prisma.$transaction(async (tx) => {
    const siblings = await tx.plannerCard.findMany({
      where: { listId: target.id, archivedAt: null, id: { not: card.id } },
      orderBy: { position: "asc" },
      select: { id: true },
    });
    const index = Math.max(0, Math.min(input.toIndex, siblings.length));
    siblings.splice(index, 0, { id: card.id });
    for (const [position, row] of siblings.entries()) {
      await tx.plannerCard.update({
        where: { id: row.id },
        data: { position, listId: target.id },
      });
    }
    if (target.id !== card.listId) await reindexCards(tx, card.listId);
  });
  return { ok: true, cardId: card.id };
}

export async function deletePlannerCard(input: {
  actor: PlannerActor;
  cardId: string;
}): Promise<PlannerResult<{ cardId: string }>> {
  const card = await prisma.plannerCard.findUnique({
    where: { id: input.cardId },
    include: { list: true },
  });
  if (!card || card.list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, card.list.boardId);
  if (!access.ok) return access;
  await prisma.$transaction(async (tx) => {
    await tx.plannerCard.delete({ where: { id: card.id } });
    await reindexCards(tx, card.listId);
  });
  return { ok: true, cardId: card.id };
}

export async function listPlannerInbox(actor: PlannerActor): Promise<PlannerInboxRecord[]> {
  const rows = await prisma.plannerInboxItem.findMany({
    where: { userId: actor.id },
    orderBy: { position: "asc" },
    include: { project: { select: { name: true } } },
  });
  return rows.map((row) => toInbox(row));
}

function toInbox(row: {
  id: string;
  title: string;
  headline: string | null;
  projectId: string | null;
  shortDescription: string | null;
  position: number;
  source: string | null;
  externalId: string | null;
  sender: string | null;
  receivedAt: Date | null;
  externalUrl: string | null;
  accountEmail: string | null;
  project: { name: string } | null;
}): PlannerInboxRecord {
  return {
    id: row.id,
    title: row.title,
    headline: displayHeadline(row.headline, row.project?.name ?? null),
    projectId: row.projectId,
    projectName: row.project?.name ?? null,
    shortDescription: row.shortDescription,
    position: row.position,
    source: row.source,
    externalId: row.externalId,
    sender: row.sender,
    receivedAt: row.receivedAt,
    externalUrl: row.externalUrl,
    accountEmail: row.accountEmail,
    accountDomain: row.accountEmail ? gmailAccountDomain(row.accountEmail) : null,
  };
}

async function loadOwnInboxItem(actor: PlannerActor, itemId: string) {
  return prisma.plannerInboxItem.findFirst({
    where: { id: itemId, userId: actor.id },
  });
}

export async function createPlannerInboxItem(input: {
  actor: PlannerActor;
  title: string;
  shortDescription?: string | null;
}): Promise<PlannerResult<{ item: PlannerInboxRecord }>> {
  const fields = await parseCardFields(input);
  if (!fields.ok) return fields;
  const created = await prisma.plannerInboxItem.create({
    data: {
      userId: input.actor.id,
      title: fields.title,
      shortDescription: fields.shortDescription,
      position: await nextInboxPosition(input.actor.id),
    },
    include: { project: { select: { name: true } } },
  });
  return {
    ok: true,
    item: {
      id: created.id,
      title: created.title,
      headline: displayHeadline(created.headline, created.project?.name ?? null),
      projectId: created.projectId,
      projectName: created.project?.name ?? null,
      shortDescription: created.shortDescription,
      position: created.position,
      source: created.source,
      externalId: created.externalId,
      sender: created.sender,
      receivedAt: created.receivedAt,
      externalUrl: created.externalUrl,
      accountEmail: created.accountEmail,
      accountDomain: created.accountEmail ? gmailAccountDomain(created.accountEmail) : null,
    },
  };
}

export async function updatePlannerInboxItem(input: {
  actor: PlannerActor;
  itemId: string;
  title: string;
  shortDescription?: string | null;
}): Promise<PlannerResult<{ item: PlannerInboxRecord }>> {
  const item = await loadOwnInboxItem(input.actor, input.itemId);
  if (!item) return { ok: false, error: plannerCopy.inboxDenied };
  const fields = await parseCardFields(input);
  if (!fields.ok) return fields;
  const updated = await prisma.plannerInboxItem.update({
    where: { id: item.id },
    data: {
      title: fields.title,
      shortDescription: fields.shortDescription,
    },
    include: { project: { select: { name: true } } },
  });
  return {
    ok: true,
    item: {
      id: updated.id,
      title: updated.title,
      headline: displayHeadline(updated.headline, updated.project?.name ?? null),
      projectId: updated.projectId,
      projectName: updated.project?.name ?? null,
      shortDescription: updated.shortDescription,
      position: updated.position,
      source: updated.source,
      externalId: updated.externalId,
      sender: updated.sender,
      receivedAt: updated.receivedAt,
      externalUrl: updated.externalUrl,
      accountEmail: updated.accountEmail,
      accountDomain: updated.accountEmail ? gmailAccountDomain(updated.accountEmail) : null,
    },
  };
}

export async function deletePlannerInboxItem(input: {
  actor: PlannerActor;
  itemId: string;
}): Promise<PlannerResult<{ itemId: string }>> {
  const item = await loadOwnInboxItem(input.actor, input.itemId);
  if (!item) return { ok: false, error: plannerCopy.inboxDenied };
  if (item.source === GMAIL_SOURCE && item.externalId) {
    await prisma.plannerInboxDismissed.upsert({
      where: {
        userId_source_externalId: {
          userId: input.actor.id,
          source: item.source,
          externalId: item.externalId,
        },
      },
      update: {},
      create: {
        userId: input.actor.id,
        source: item.source,
        externalId: item.externalId,
      },
    });
  }
  await prisma.plannerInboxItem.delete({ where: { id: item.id } });
  return { ok: true, itemId: item.id };
}

export async function movePlannerInboxItemToList(input: {
  actor: PlannerActor;
  itemId: string;
  listId: string;
}): Promise<PlannerResult<{ card: PlannerCardRecord }>> {
  const item = await loadOwnInboxItem(input.actor, input.itemId);
  if (!item) return { ok: false, error: plannerCopy.inboxDenied };
  const list = await prisma.plannerList.findUnique({ where: { id: input.listId } });
  if (!list || list.archivedAt) return { ok: false, error: plannerCopy.notFound };
  const access = await requireBoardAccess(input.actor, list.boardId);
  if (!access.ok) return access;
  const emailText = item.source === GMAIL_SOURCE ? await plannerGmailCardText(input.actor, item) : null;
  const created = await prisma.$transaction(async (tx) => {
    const owned = await tx.plannerInboxItem.findFirst({
      where: { id: item.id, userId: input.actor.id },
    });
    if (!owned) return null;
    const card = await tx.plannerCard.create({
      data: {
        listId: list.id,
        title: owned.title,
        shortDescription: emailText ?? owned.shortDescription,
        source: owned.source,
        sender: owned.sender,
        receivedAt: owned.receivedAt,
        externalUrl: owned.externalUrl,
        accountEmail: owned.accountEmail,
        position: await nextCardPosition(list.id),
        createdById: input.actor.id,
      },
      include: { project: { select: { name: true } } },
    });
    await tx.plannerInboxItem.delete({ where: { id: owned.id } });
    if (owned.source === GMAIL_SOURCE && owned.externalId) {
      await tx.plannerInboxDismissed.upsert({
        where: {
          userId_source_externalId: {
            userId: input.actor.id,
            source: owned.source,
            externalId: owned.externalId,
          },
        },
        update: {},
        create: {
          userId: input.actor.id,
          source: owned.source,
          externalId: owned.externalId,
        },
      });
    }
    return card;
  });
  if (!created) return { ok: false, error: plannerCopy.inboxDenied };
  return { ok: true, card: toCard(created) };
}

export async function defaultPlannerBoardId(actor: PlannerActor) {
  const recent = await listRecentPlannerBoards(actor, 1);
  if (recent[0]) return recent[0].id;
  const boards = await listPlannerBoards(actor);
  return boards[0]?.id ?? null;
}
