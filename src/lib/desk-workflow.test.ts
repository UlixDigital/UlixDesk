import { describe, expect, it } from "vitest";
import {
  DESK_TICKET_STATUSES,
  allowedDeskTransitions,
  canTransitionDeskTicket,
  deskStatusMeta,
  deskTicketKey,
  parseDeskTicketKey,
  type DeskTicketStatus,
} from "@/lib/desk-workflow";

const ALLOWED: Record<DeskTicketStatus, DeskTicketStatus[]> = {
  OPEN: ["IN_PROGRESS", "WAITING_FOR_CUSTOMER", "ESCALATED_TO_TEAM_LEAD", "CANCELLED"],
  IN_PROGRESS: ["AI_REVIEW", "WAITING_FOR_CUSTOMER", "ESCALATED_TO_TEAM_LEAD", "CANCELLED"],
  AI_REVIEW: ["HUMAN_QA", "CHANGES_REQUIRED", "WAITING_FOR_CUSTOMER", "ESCALATED_TO_TEAM_LEAD", "CANCELLED"],
  HUMAN_QA: ["COMPLETED", "CHANGES_REQUIRED", "WAITING_FOR_CUSTOMER", "ESCALATED_TO_TEAM_LEAD", "CANCELLED"],
  CHANGES_REQUIRED: ["IN_PROGRESS", "WAITING_FOR_CUSTOMER", "ESCALATED_TO_TEAM_LEAD", "CANCELLED"],
  COMPLETED: ["IN_PROGRESS"],
  ESCALATED_TO_TEAM_LEAD: ["IN_PROGRESS", "AI_REVIEW", "HUMAN_QA", "WAITING_FOR_CUSTOMER", "CANCELLED"],
  WAITING_FOR_CUSTOMER: ["IN_PROGRESS", "CUSTOMER_RESPONDED", "ESCALATED_TO_TEAM_LEAD", "CANCELLED"],
  CUSTOMER_RESPONDED: [
    "IN_PROGRESS",
    "AI_REVIEW",
    "HUMAN_QA",
    "WAITING_FOR_CUSTOMER",
    "ESCALATED_TO_TEAM_LEAD",
    "CANCELLED",
  ],
  CANCELLED: ["OPEN"],
};

describe("desk workflow", () => {
  it("has exactly the ten statuses with their labels", () => {
    expect(DESK_TICKET_STATUSES.map((status) => [status, deskStatusMeta[status].label])).toEqual([
      ["OPEN", "Open"],
      ["IN_PROGRESS", "In Progress"],
      ["AI_REVIEW", "AI Review"],
      ["HUMAN_QA", "Human QA"],
      ["CHANGES_REQUIRED", "Changes Required"],
      ["COMPLETED", "Completed"],
      ["ESCALATED_TO_TEAM_LEAD", "Escalated to Team Lead"],
      ["WAITING_FOR_CUSTOMER", "Waiting for Customer"],
      ["CUSTOMER_RESPONDED", "Customer Responded"],
      ["CANCELLED", "Cancelled"],
    ]);
    for (const status of DESK_TICKET_STATUSES) {
      expect(deskStatusMeta[status].badgeClass).toContain("dark:");
    }
  });

  it.each(DESK_TICKET_STATUSES)("allows exactly the listed moves from %s", (from) => {
    for (const to of DESK_TICKET_STATUSES) {
      expect(canTransitionDeskTicket(from, to), `${from} -> ${to}`).toBe(ALLOWED[from].includes(to));
    }
  });

  it("marks Completed and Changes Required as the next steps from Human QA", () => {
    const labels = (emphasis: "primary" | "secondary") =>
      allowedDeskTransitions("HUMAN_QA")
        .filter((item) => item.emphasis === emphasis)
        .map((item) => item.label);
    expect(labels("primary")).toEqual(["Completed", "Changes Required"]);
    expect(labels("secondary")).toEqual(["Escalated to Team Lead", "Waiting for Customer", "Cancel"]);
  });

  it("labels the two reopen moves", () => {
    expect(allowedDeskTransitions("COMPLETED")).toEqual([{ to: "IN_PROGRESS", label: "Reopen", emphasis: "primary" }]);
    expect(allowedDeskTransitions("CANCELLED")).toEqual([{ to: "OPEN", label: "Reopen", emphasis: "primary" }]);
  });

  it("parses DESK keys", () => {
    expect(deskTicketKey(12)).toBe("DESK-12");
    expect(parseDeskTicketKey("DESK-12")).toBe(12);
    expect(parseDeskTicketKey("desk-3")).toBe(3);
    expect(parseDeskTicketKey("ABC-1")).toBeNull();
  });
});
