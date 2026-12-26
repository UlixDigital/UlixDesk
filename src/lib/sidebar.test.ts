import { describe, expect, it } from "vitest";
import { resolveSidebarCollapsed, SIDEBAR_COOKIE } from "@/lib/sidebar";

describe("sidebar collapsed preference resolution", () => {
  it("defaults to expanded when the cookie is missing", () => {
    expect(SIDEBAR_COOKIE).toBe("ulixdesk_sidebar_collapsed");
    expect(resolveSidebarCollapsed(undefined)).toBe(false);
    expect(resolveSidebarCollapsed(null)).toBe(false);
    expect(resolveSidebarCollapsed("")).toBe(false);
    expect(resolveSidebarCollapsed("0")).toBe(false);
    expect(resolveSidebarCollapsed("false")).toBe(false);
  });

  it("honors an explicit collapsed preference", () => {
    expect(resolveSidebarCollapsed("1")).toBe(true);
    expect(resolveSidebarCollapsed("true")).toBe(true);
  });

  it("falls back to expanded for an invalid cookie", () => {
    expect(resolveSidebarCollapsed("yes")).toBe(false);
    expect(resolveSidebarCollapsed("TRUE")).toBe(false);
    expect(resolveSidebarCollapsed(" 1")).toBe(false);
  });
});
