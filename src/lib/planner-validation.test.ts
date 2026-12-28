import { describe, expect, it } from "vitest";
import { canAccessPlannerBoard, canManagePlannerBoard } from "@/lib/planner-access";
import {
  clampPlannerInboxWidth,
  parsePlannerInboxWidth,
  parsePlannerPanes,
  plannerInboxWidthStorageKey,
  plannerPaneStorageKey,
} from "@/lib/planner-panes";
import {
  validateCardTitle,
  validateDescription,
} from "@/lib/planner-validation";

describe("planner description cap", () => {
  it("accepts a long multi-paragraph body up to 50,000 characters", () => {
    const email = Array.from({ length: 300 }, (_, index) => `word${index}`).join(" ");
    expect(validateDescription(`${email}\r\n\r\nThanks`)).toEqual({
      ok: true,
      shortDescription: `${email}\n\nThanks`,
    });
    expect(validateDescription("a".repeat(50_000)).ok).toBe(true);
    expect(validateDescription("a".repeat(50_001)).ok).toBe(false);
  });
});

describe("planner card title", () => {
  it("requires a title", () => {
    expect(validateCardTitle("   ").ok).toBe(false);
    expect(validateCardTitle("Ship it")).toEqual({ ok: true, title: "Ship it" });
  });
});

describe("planner board access", () => {
  const creator = { id: "creator", role: "member" };
  const member = { id: "member", role: "member" };
  const owner = { id: "owner", role: "owner" };
  const admin = { id: "admin", role: "admin" };
  const manager = { id: "manager", role: "manager" };

  it("lets only the creator open a private board", () => {
    const board = { createdById: "creator", visibility: "private", archivedAt: null, members: [] };
    expect(canAccessPlannerBoard(creator, board)).toBe(true);
    for (const actor of [member, owner, admin, manager]) {
      expect(canAccessPlannerBoard(actor, board)).toBe(false);
    }
  });

  it("lets the creator and invited members open a shared board", () => {
    const board = {
      createdById: "creator",
      visibility: "shared",
      archivedAt: null,
      members: [{ userId: "member" }],
    };
    expect(canAccessPlannerBoard(creator, board)).toBe(true);
    expect(canAccessPlannerBoard(member, board)).toBe(true);
    expect(canAccessPlannerBoard(owner, board)).toBe(false);
    expect(canAccessPlannerBoard(admin, board)).toBe(false);
    expect(canManagePlannerBoard(member, board)).toBe(false);
  });
});

describe("planner pane persistence", () => {
  it("keys storage by user and keeps at least one pane open", () => {
    expect(plannerPaneStorageKey("user-1")).toBe("ulixdesk-planner-panes:user-1");
    expect(parsePlannerPanes(JSON.stringify({ inbox: true, board: false }))).toEqual({
      inbox: true,
      board: false,
    });
    expect(parsePlannerPanes(JSON.stringify({ inbox: false, board: false }))).toEqual({
      inbox: false,
      board: true,
    });
  });

  it("clamps the inbox pane width and keys it by user", () => {
    expect(plannerInboxWidthStorageKey("user-1")).toBe("ulixdesk-planner-inbox-width:user-1");
    expect(parsePlannerInboxWidth(null)).toBe(312);
    expect(clampPlannerInboxWidth(100)).toBe(240);
    expect(clampPlannerInboxWidth(900)).toBe(520);
    expect(clampPlannerInboxWidth(400, 600)).toBe(280);
  });
});
