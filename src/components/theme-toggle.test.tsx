/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/settings/actions", () => ({
  saveThemePreferenceAction: vi.fn(async () => ({ ok: true, theme: "dark" })),
}));

import { ThemeToggle } from "@/components/theme-toggle";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("theme toggle", () => {
  it("shows text labels in the settings control", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(createElement(ThemeToggle));
    });
    expect(container.textContent).toContain("Dark");
    expect(container.textContent).toContain("Light");
    root.unmount();
    container.remove();
  });

  it("uses icon-only buttons with accessible names in the compact sidebar control", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(createElement(ThemeToggle, { compact: true }));
    });
    const dark = container.querySelector('button[aria-label="Dark theme"]');
    const light = container.querySelector('button[aria-label="Light theme"]');
    expect(dark).toBeTruthy();
    expect(light).toBeTruthy();
    expect(dark?.textContent?.trim()).toBe("");
    expect(light?.textContent?.trim()).toBe("");
    expect(container.textContent).not.toContain("Dark");
    expect(container.textContent).not.toContain("Light");
    expect(container.querySelector('[role="group"]')?.className).toContain("bg-page");
    expect(container.querySelector('[role="group"]')?.className).toContain("border-line");
    expect(dark?.className).toContain("bg-surface-raised");
    root.unmount();
    container.remove();
  });
});
