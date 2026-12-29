import { describe, expect, it } from "vitest";
import {
  BOARD_STATUSES,
  boardStatusForLegacyStatus,
  isBoardPriority,
  isBoardStatus,
  legacyStatusForBoardStatus,
  sortBoardListTasks,
} from "@/lib/board-workflow";

describe("board status sync", () => {
  it("maps Completed and Cancelled to legacy done and every other status to open", () => {
    expect(legacyStatusForBoardStatus("COMPLETED")).toBe("done");
    expect(legacyStatusForBoardStatus("CANCELLED")).toBe("done");
    for (const status of BOARD_STATUSES) {
      if (status === "COMPLETED" || status === "CANCELLED") continue;
      expect(legacyStatusForBoardStatus(status)).toBe("open");
    }
  });

  it("keeps Cancelled when legacy status is marked done and reopens terminal rows", () => {
    expect(boardStatusForLegacyStatus("done", "IN_PROGRESS")).toBe("COMPLETED");
    expect(boardStatusForLegacyStatus("done", "CANCELLED")).toBe("CANCELLED");
    expect(boardStatusForLegacyStatus("open", "COMPLETED")).toBe("OPEN");
    expect(boardStatusForLegacyStatus("open", "CANCELLED")).toBe("OPEN");
    expect(boardStatusForLegacyStatus("open", "HUMAN_QA")).toBe("HUMAN_QA");
  });

  it("accepts all ten Desk statuses and the four priorities", () => {
    expect(BOARD_STATUSES).toHaveLength(10);
    for (const status of BOARD_STATUSES) expect(isBoardStatus(status)).toBe(true);
    expect(isBoardStatus("WAITING_TO_START")).toBe(false);
    expect(isBoardPriority("URGENT")).toBe(true);
    expect(isBoardPriority("CRITICAL")).toBe(false);
  });
});

describe("list view sorting", () => {
  it("keeps Completed and Cancelled below every active task", () => {
    const sorted = sortBoardListTasks([
      { id: "done-new", boardStatus: "COMPLETED", updatedAt: "2026-12-29T12:00:00.000Z" },
      { id: "open-old", boardStatus: "OPEN", updatedAt: "2026-12-28T08:00:00.000Z" },
      { id: "cancelled", boardStatus: "CANCELLED", updatedAt: "2026-12-29T13:00:00.000Z" },
      { id: "progress", boardStatus: "IN_PROGRESS", updatedAt: "2026-12-29T09:00:00.000Z" },
    ]);
    expect(sorted.map((task) => task.id)).toEqual(["progress", "open-old", "cancelled", "done-new"]);
  });
});
