import { describe, expect, it } from "vitest";
import { DEFAULT_THEME, resolveTheme, THEME_COOKIE } from "@/lib/theme";

describe("theme preference resolution", () => {
  it("defaults to dark when the cookie is missing", () => {
    expect(DEFAULT_THEME).toBe("dark");
    expect(THEME_COOKIE).toBe("ulixdesk_theme");
    expect(resolveTheme(undefined)).toBe("dark");
    expect(resolveTheme(null)).toBe("dark");
    expect(resolveTheme("")).toBe("dark");
  });

  it("honors an explicit light preference", () => {
    expect(resolveTheme("light")).toBe("light");
  });

  it("falls back to dark for an invalid cookie", () => {
    expect(resolveTheme("dark")).toBe("dark");
    expect(resolveTheme("LIGHT")).toBe("dark");
    expect(resolveTheme("system")).toBe("dark");
    expect(resolveTheme("blue")).toBe("dark");
    expect(resolveTheme(" light")).toBe("dark");
  });
});
