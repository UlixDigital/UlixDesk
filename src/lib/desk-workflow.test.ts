import { describe, expect, it } from "vitest";
import {
  DESK_TICKET_STATUSES,
  allowedDeskTransitions,
  canTransitionDeskTicket,
  deskStatusMeta,
  deskTicketKey,
  parseDeskTicketKey,
} from "@/lib/desk-workflow";

describe("desk workflow", () => {
  it("defines metadata for all 12 statuses", () => {
    expect(DESK_TICKET_STATUSES).toHaveLength(12);
    for (const status of DESK_TICKET_STATUSES) {
      expect(deskStatusMeta[status].label.length).toBeGreaterThan(0);
      expect(deskStatusMeta[status].badgeClass.length).toBeGreaterThan(0);
    }
    expect(deskStatusMeta.DONE.label).toBe("Done");
  });

  it("allows the Slice 1 transitions", () => {
    expect(canTransitionDeskTicket("WAITING_TO_START", "TASK_IN_PROGRESS")).toBe(true);
    expect(canTransitionDeskTicket("TASK_IN_PROGRESS", "COMPLETED_BY_DEV_TEAM")).toBe(true);
    expect(canTransitionDeskTicket("COMPLETED_BY_DEV_TEAM", "DONE")).toBe(true);
    expect(canTransitionDeskTicket("DONE", "TASK_IN_PROGRESS")).toBe(true);
    expect(canTransitionDeskTicket("WAITING_TO_START", "ON_HOLD")).toBe(true);
    expect(canTransitionDeskTicket("ON_HOLD", "TASK_IN_PROGRESS")).toBe(true);
    expect(canTransitionDeskTicket("TASK_IN_PROGRESS", "CHANGES_REQUIRED")).toBe(true);
    expect(canTransitionDeskTicket("CHANGES_REQUIRED", "TASK_IN_PROGRESS")).toBe(true);
    expect(canTransitionDeskTicket("WAITING_TO_START", "CANCELLED")).toBe(true);
    expect(canTransitionDeskTicket("CANCELLED", "WAITING_TO_START")).toBe(true);
    expect(canTransitionDeskTicket("TASK_IN_PROGRESS", "WAITING_FOR_CUSTOMER")).toBe(true);
    expect(canTransitionDeskTicket("WAITING_FOR_CUSTOMER", "TASK_IN_PROGRESS")).toBe(true);
    expect(canTransitionDeskTicket("CUSTOMER_RESPONDED", "WAITING_FOR_CUSTOMER")).toBe(true);
    expect(allowedDeskTransitions("COMPLETED_BY_DEV_TEAM").map((item) => item.label)).toContain(
      "Completed & Closed",
    );
  });

  it("rejects invalid transitions and leaves unused Slice 2 statuses unwired", () => {
    expect(canTransitionDeskTicket("WAITING_TO_START", "DONE")).toBe(false);
    expect(canTransitionDeskTicket("DONE", "CANCELLED")).toBe(false);
    expect(canTransitionDeskTicket("AI_REVIEW", "DONE")).toBe(false);
    expect(allowedDeskTransitions("UNDER_REVIEW")).toEqual([]);
    expect(allowedDeskTransitions("WAITING_FOR_CUSTOMER").map((item) => item.label)).toContain("Resume Task");
  });

  it("parses DESK keys", () => {
    expect(deskTicketKey(12)).toBe("DESK-12");
    expect(parseDeskTicketKey("DESK-12")).toBe(12);
    expect(parseDeskTicketKey("desk-3")).toBe(3);
    expect(parseDeskTicketKey("ABC-1")).toBeNull();
  });
});
