import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createProject } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { createTestUser } from "@/lib/test-actor";
import {
  archivePlannerList,
  createPlannerBoard,
  createPlannerCard,
  createPlannerInboxItem,
  createPlannerList,
  deletePlannerInboxItem,
  getPlannerBoard,
  invitePlannerBoardMember,
  listPlannerBoards,
  listPlannerInbox,
  movePlannerCard,
  movePlannerInboxItemToList,
  movePlannerList,
  removePlannerBoardMember,
  renamePlannerList,
  updatePlannerBoard,
  setPlannerCardCompleted,
  updatePlannerCard,
  updatePlannerInboxItem,
} from "@/lib/planner";

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function roles() {
  const owner = await createTestUser("owner", "owner-planner@ulix.test");
  const admin = await createTestUser("admin", "admin-planner@ulix.test");
  const manager = await createTestUser("manager", "manager-planner@ulix.test");
  const member = await createTestUser("member", "member-planner@ulix.test");
  const other = await createTestUser("member", "other-planner@ulix.test");
  return { owner, admin, manager, member, other };
}

describe("private planner boards", () => {
  it("lets only the creator view or edit a private board", async () => {
    const { owner, admin, manager, member, other } = await roles();
    const created = await createPlannerBoard({ actor: member, title: "Secret launch" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(await getPlannerBoard(member, created.board.id)).not.toBeNull();
    for (const actor of [other, manager, admin, owner]) {
      expect(await getPlannerBoard(actor, created.board.id)).toBeNull();
      expect((await listPlannerBoards(actor)).map((board) => board.id)).not.toContain(created.board.id);
    }
    const list = await createPlannerList({ actor: other, boardId: created.board.id, title: "Nope" });
    expect(list.ok).toBe(false);
  });
});

describe("shared planner boards", () => {
  it("limits shared boards to the creator and invited members", async () => {
    const { owner, admin, member, other } = await roles();
    const created = await createPlannerBoard({
      actor: member,
      title: "Team board",
      visibility: "shared",
      background: "deep-ocean",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect((await invitePlannerBoardMember({ actor: member, boardId: created.board.id, userId: other.id })).ok).toBe(true);
    expect(await getPlannerBoard(other, created.board.id)).not.toBeNull();
    expect(await getPlannerBoard(admin, created.board.id)).toBeNull();
    expect(await getPlannerBoard(owner, created.board.id)).toBeNull();

    const list = await createPlannerList({ actor: other, boardId: created.board.id, title: "Doing" });
    expect(list.ok).toBe(true);

    expect((await removePlannerBoardMember({ actor: member, boardId: created.board.id, userId: other.id })).ok).toBe(true);
    expect(await getPlannerBoard(other, created.board.id)).toBeNull();

    await invitePlannerBoardMember({ actor: member, boardId: created.board.id, userId: other.id });
    expect(await getPlannerBoard(other, created.board.id)).not.toBeNull();
    await updatePlannerBoard({ actor: member, boardId: created.board.id, visibility: "private" });
    expect(await getPlannerBoard(other, created.board.id)).toBeNull();
    expect(await getPlannerBoard(member, created.board.id)).not.toBeNull();
  });
});

describe("personal inbox isolation", () => {
  it("hides one user's inbox from every other role", async () => {
    const { owner, admin, manager, member, other } = await roles();
    const created = await createPlannerInboxItem({
      actor: member,
      title: "Private capture",
      shortDescription: "Only mine",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect((await listPlannerInbox(member)).map((item) => item.id)).toEqual([created.item.id]);
    for (const actor of [other, manager, admin, owner]) {
      expect(await listPlannerInbox(actor)).toEqual([]);
      expect((await updatePlannerInboxItem({ actor, itemId: created.item.id, title: "Hacked" })).ok).toBe(false);
      expect((await deletePlannerInboxItem({ actor, itemId: created.item.id })).ok).toBe(false);
    }
    expect((await listPlannerInbox(member))[0]?.title).toBe("Private capture");
  });
});

describe("card and inbox validation", () => {
  it("accepts 50,000 character descriptions and rejects longer ones on cards and inbox items", async () => {
    const member = await createTestUser("member", "caps-planner@ulix.test");
    const board = await createPlannerBoard({ actor: member, title: "Caps" });
    expect(board.ok).toBe(true);
    if (!board.ok) return;
    const list = await createPlannerList({ actor: member, boardId: board.board.id, title: "Todo" });
    expect(list.ok).toBe(true);
    if (!list.ok) return;
    const okCard = await createPlannerCard({
      actor: member,
      listId: list.list.id,
      title: "At the cap",
      shortDescription: "b".repeat(50_000),
    });
    expect(okCard.ok).toBe(true);
    const badCard = await createPlannerCard({
      actor: member,
      listId: list.list.id,
      title: "Too long",
      shortDescription: "b".repeat(50_001),
    });
    expect(badCard.ok).toBe(false);
    const okInbox = await createPlannerInboxItem({
      actor: member,
      title: "Inbox at the cap",
      shortDescription: "c".repeat(50_000),
    });
    expect(okInbox.ok).toBe(true);
    const badInbox = await createPlannerInboxItem({
      actor: member,
      title: "Inbox too long",
      shortDescription: "c".repeat(50_001),
    });
    expect(badInbox.ok).toBe(false);

    if (!okCard.ok) return;
    const long = `${"word ".repeat(400)}\n\nSecond paragraph.`.trim();
    const saved = await updatePlannerCard({
      actor: member,
      cardId: okCard.card.id,
      title: "At the cap",
      shortDescription: long,
    });
    expect(saved.ok && saved.card.shortDescription).toBe(long);
  });

  it("stores cards with title and short description only", async () => {
    const member = await createTestUser("member", "headline-planner@ulix.test");
    const board = await createPlannerBoard({ actor: member, title: "Headlines" });
    if (!board.ok) return;
    const list = await createPlannerList({ actor: member, boardId: board.board.id, title: "Todo" });
    if (!list.ok) return;
    const card = await createPlannerCard({
      actor: member,
      listId: list.list.id,
      title: "Plain card",
      shortDescription: "Shown on the face",
    });
    expect(card.ok).toBe(true);
    if (!card.ok) return;
    expect(card.card.title).toBe("Plain card");
    expect(card.card.shortDescription).toBe("Shown on the face");
    const stored = await prisma.plannerCard.findUniqueOrThrow({ where: { id: card.card.id } });
    expect(stored.headline).toBeNull();
    expect(stored.projectId).toBeNull();
  });
});

describe("list headlines", () => {
  it("links a list to a project, keeps a custom headline, and falls back when the project is deleted", async () => {
    const member = await createTestUser("member", "list-headline-planner@ulix.test");
    const project = await createProject({
      name: "Website",
      description: null,
      clientId: null,
      billable: true,
    });
    const board = await createPlannerBoard({ actor: member, title: "Headlines" });
    if (!board.ok) return;

    const linked = await createPlannerList({
      actor: member,
      boardId: board.board.id,
      title: "",
      projectId: project.id,
    });
    expect(linked.ok).toBe(true);
    if (!linked.ok) return;
    expect(linked.list.projectId).toBe(project.id);
    expect(linked.list.projectName).toBe("Website");
    expect(linked.list.title).toBe("Website");

    const custom = await createPlannerList({
      actor: member,
      boardId: board.board.id,
      title: "AI Shopping Companion",
    });
    expect(custom.ok).toBe(true);
    if (!custom.ok) return;
    expect(custom.list.projectId).toBeNull();
    expect(custom.list.title).toBe("AI Shopping Companion");

    expect(
      (await renamePlannerList({ actor: member, listId: custom.list.id, title: "Backlog", projectId: project.id })).ok,
    ).toBe(true);
    let detail = await getPlannerBoard(member, board.board.id);
    expect(detail?.lists.find((list) => list.id === custom.list.id)?.projectName).toBe("Website");

    await prisma.project.delete({ where: { id: project.id } });
    const after = await prisma.plannerList.findUniqueOrThrow({ where: { id: linked.list.id } });
    expect(after.projectId).toBeNull();
    expect(after.title).toBe("Website");
    detail = await getPlannerBoard(member, board.board.id);
    const fallenBack = detail?.lists.find((list) => list.id === linked.list.id);
    expect(fallenBack?.projectName).toBeNull();
    expect(fallenBack?.title).toBe("Website");
  });
});

describe("inbox to board", () => {
  it("moves an inbox item onto an accessible list and refuses an inaccessible board", async () => {
    const member = await createTestUser("member", "move-planner@ulix.test");
    const other = await createTestUser("member", "move-other-planner@ulix.test");
    const own = await createPlannerBoard({ actor: member, title: "Mine" });
    const hidden = await createPlannerBoard({ actor: other, title: "Theirs" });
    if (!own.ok || !hidden.ok) return;
    const ownList = await createPlannerList({ actor: member, boardId: own.board.id, title: "Doing" });
    const hiddenList = await createPlannerList({ actor: other, boardId: hidden.board.id, title: "Doing" });
    if (!ownList.ok || !hiddenList.ok) return;
    const item = await createPlannerInboxItem({ actor: member, title: "Move me", shortDescription: "Go" });
    if (!item.ok) return;

    const denied = await movePlannerInboxItemToList({
      actor: member,
      itemId: item.item.id,
      listId: hiddenList.list.id,
    });
    expect(denied.ok).toBe(false);
    expect((await listPlannerInbox(member)).map((row) => row.id)).toContain(item.item.id);

    const moved = await movePlannerInboxItemToList({
      actor: member,
      itemId: item.item.id,
      listId: ownList.list.id,
    });
    expect(moved.ok).toBe(true);
    expect(await listPlannerInbox(member)).toEqual([]);
    const board = await getPlannerBoard(member, own.board.id);
    expect(board?.lists[0]?.cards.map((card) => card.title)).toEqual(["Move me"]);
  });
});

describe("lists and cards", () => {
  it("creates, renames, reorders, and archives lists, and moves cards across lists", async () => {
    const member = await createTestUser("member", "lists-planner@ulix.test");
    const board = await createPlannerBoard({ actor: member, title: "Flow" });
    if (!board.ok) return;
    const first = await createPlannerList({ actor: member, boardId: board.board.id, title: "One" });
    const second = await createPlannerList({ actor: member, boardId: board.board.id, title: "Two" });
    if (!first.ok || !second.ok) return;
    expect((await renamePlannerList({ actor: member, listId: first.list.id, title: "Backlog" })).ok).toBe(true);
    expect((await movePlannerList({ actor: member, listId: second.list.id, toIndex: 0 })).ok).toBe(true);
    let detail = await getPlannerBoard(member, board.board.id);
    expect(detail?.lists.map((list) => list.title)).toEqual(["Two", "Backlog"]);

    const cardA = await createPlannerCard({ actor: member, listId: first.list.id, title: "A" });
    const cardB = await createPlannerCard({ actor: member, listId: first.list.id, title: "B" });
    if (!cardA.ok || !cardB.ok) return;
    expect((await movePlannerCard({ actor: member, cardId: cardB.card.id, toListId: first.list.id, toIndex: 0 })).ok).toBe(true);
    expect((await movePlannerCard({ actor: member, cardId: cardA.card.id, toListId: second.list.id, toIndex: 0 })).ok).toBe(true);
    detail = await getPlannerBoard(member, board.board.id);
    const backlog = detail?.lists.find((list) => list.title === "Backlog");
    const two = detail?.lists.find((list) => list.title === "Two");
    expect(backlog?.cards.map((card) => card.title)).toEqual(["B"]);
    expect(two?.cards.map((card) => card.title)).toEqual(["A"]);

    expect((await archivePlannerList({ actor: member, listId: second.list.id })).ok).toBe(true);
    detail = await getPlannerBoard(member, board.board.id);
    expect(detail?.lists.map((list) => list.title)).toEqual(["Backlog"]);

    const updated = await updatePlannerCard({
      actor: member,
      cardId: cardB.card.id,
      title: "B2",
      shortDescription: "Shown on the card",
    });
    expect(updated.ok).toBe(true);
  });

  it("toggles card completion for board members and rejects outsiders", async () => {
    const { owner, admin, member, other } = await roles();
    const board = await createPlannerBoard({ actor: member, title: "Done board" });
    expect(board.ok).toBe(true);
    if (!board.ok) return;
    const list = await createPlannerList({ actor: member, boardId: board.board.id, title: "Doing" });
    expect(list.ok).toBe(true);
    if (!list.ok) return;
    const created = await createPlannerCard({ actor: member, listId: list.list.id, title: "Ship it" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.card.completed).toBe(false);

    const completed = await setPlannerCardCompleted({
      actor: member,
      cardId: created.card.id,
      completed: true,
    });
    expect(completed.ok).toBe(true);
    if (!completed.ok) return;
    expect(completed.card.completed).toBe(true);
    const stored = await prisma.plannerCard.findUniqueOrThrow({ where: { id: created.card.id } });
    expect(stored.completed).toBe(true);
    expect(stored.completedAt).toBeInstanceOf(Date);

    const detail = await getPlannerBoard(member, board.board.id);
    expect(detail?.lists[0]?.cards[0]?.completed).toBe(true);

    for (const actor of [other, admin, owner]) {
      const denied = await setPlannerCardCompleted({
        actor,
        cardId: created.card.id,
        completed: false,
      });
      expect(denied.ok).toBe(false);
    }
    expect((await prisma.plannerCard.findUniqueOrThrow({ where: { id: created.card.id } })).completed).toBe(true);

    const unmarked = await setPlannerCardCompleted({
      actor: member,
      cardId: created.card.id,
      completed: false,
    });
    expect(unmarked.ok).toBe(true);
    if (!unmarked.ok) return;
    expect(unmarked.card.completed).toBe(false);
    const cleared = await prisma.plannerCard.findUniqueOrThrow({ where: { id: created.card.id } });
    expect(cleared.completed).toBe(false);
    expect(cleared.completedAt).toBeNull();
  });
});
