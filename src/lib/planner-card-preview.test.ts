import { describe, expect, it } from "vitest";
import { clipCardDescriptionPreview } from "@/lib/planner-card-preview";

describe("card description preview", () => {
  it("leaves short descriptions untouched", () => {
    expect(clipCardDescriptionPreview("Line one\n\nLine two")).toBe("Line one\n\nLine two");
    expect(clipCardDescriptionPreview("a".repeat(100))).toBe("a".repeat(100));
    expect(clipCardDescriptionPreview(null)).toBe("");
  });

  it("clips long text at 100 characters with an ellipsis", () => {
    expect(clipCardDescriptionPreview("a".repeat(101))).toBe(`${"a".repeat(100)}…`);
    const email = "Hi Amy,\n\n" + "word ".repeat(200);
    const preview = clipCardDescriptionPreview(email);
    expect(preview.startsWith("Hi Amy, word word")).toBe(true);
    expect(preview.endsWith("…")).toBe(true);
    expect(preview.length).toBeLessThanOrEqual(101);
    expect(preview).not.toContain("\n");
  });

  it("does not split an emoji at the cut", () => {
    expect(clipCardDescriptionPreview(`${"a".repeat(99)}😀 tail`)).toBe(`${"a".repeat(99)}…`);
  });
});
