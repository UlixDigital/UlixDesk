import { describe, expect, it } from "vitest";
import { parseStaffCommentVisibility, serializeDeskComment } from "@/lib/desk-comments";

describe("desk comment visibility helpers", () => {
  it("defaults omitted staff visibility to PUBLIC and rejects unknown values", () => {
    expect(parseStaffCommentVisibility(undefined)).toEqual({ ok: true, visibility: "PUBLIC" });
    expect(parseStaffCommentVisibility("INTERNAL")).toEqual({ ok: true, visibility: "INTERNAL" });
    expect(parseStaffCommentVisibility("PUBLIC")).toEqual({ ok: true, visibility: "PUBLIC" });
    expect(parseStaffCommentVisibility("secret").ok).toBe(false);
  });

  it("treats missing visibility as PUBLIC when serializing existing comments", () => {
    const serialized = serializeDeskComment({
      id: "c1",
      authorType: "STAFF",
      body: "<p>Hello</p>",
      createdAt: new Date("2026-12-28T00:00:00.000Z"),
      staffUser: { id: "u1", name: "Staff", email: "staff@ulix.test" },
      customer: null,
    });
    expect(serialized.visibility).toBe("PUBLIC");
  });
});
