import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/planner/cards/[cardId]/complete/route";
import { apiCodes } from "@/lib/api-errors";
import { authCopy } from "@/lib/auth-copy";
import { prisma } from "@/lib/db";
import {
  createPlannerBoard,
  createPlannerCard,
  createPlannerList,
} from "@/lib/planner";
import { plannerCopy } from "@/lib/planner-copy";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { signInAs } from "@/lib/test-actor";

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

function call(cardId: string, body: unknown, cookie?: string) {
  const headers = new Headers({
    host: "127.0.0.1:3000",
    "content-type": "application/json",
  });
  if (cookie) headers.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return POST(
    new Request(`http://127.0.0.1:3000/api/planner/cards/${cardId}/complete`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ cardId }) },
  );
}

describe("POST /api/planner/cards/[cardId]/complete", () => {
  it("requires a session, board access, and an existing card", async () => {
    const member = await signInAs("member", "complete-member@ulix.test");
    const outsider = await signInAs("member", "complete-outsider@ulix.test");
    const board = await createPlannerBoard({ actor: member.user, title: "Private complete" });
    expect(board.ok).toBe(true);
    if (!board.ok) return;
    const list = await createPlannerList({ actor: member.user, boardId: board.board.id, title: "Todo" });
    expect(list.ok).toBe(true);
    if (!list.ok) return;
    const card = await createPlannerCard({ actor: member.user, listId: list.list.id, title: "Toggle me" });
    expect(card.ok).toBe(true);
    if (!card.ok) return;

    const anonymous = await call(card.card.id, { completed: true });
    expect(anonymous.status).toBe(401);
    expect(await anonymous.json()).toEqual({
      error: authCopy.apiAuthRequired,
      code: apiCodes.AUTH_REQUIRED,
    });

    const forbidden = await call(card.card.id, { completed: true }, outsider.cookie);
    expect(forbidden.status).toBe(403);
    expect(await forbidden.json()).toEqual({
      error: plannerCopy.denied,
      code: apiCodes.FORBIDDEN,
    });
    expect((await prisma.plannerCard.findUniqueOrThrow({ where: { id: card.card.id } })).completed).toBe(false);

    const missing = await call("missing-card-id", { completed: true }, member.cookie);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({
      error: plannerCopy.notFound,
      code: apiCodes.PLANNER_NOT_FOUND,
    });

    const marked = await call(card.card.id, { completed: true }, member.cookie);
    expect(marked.status).toBe(200);
    expect(await marked.json()).toEqual({ card: { id: card.card.id, completed: true } });
    const stored = await prisma.plannerCard.findUniqueOrThrow({ where: { id: card.card.id } });
    expect(stored.completed).toBe(true);
    expect(stored.completedAt).toBeInstanceOf(Date);

    const unmarked = await call(card.card.id, { completed: false }, member.cookie);
    expect(unmarked.status).toBe(200);
    expect(await unmarked.json()).toEqual({ card: { id: card.card.id, completed: false } });
    const cleared = await prisma.plannerCard.findUniqueOrThrow({ where: { id: card.card.id } });
    expect(cleared.completed).toBe(false);
    expect(cleared.completedAt).toBeNull();
  });
});
