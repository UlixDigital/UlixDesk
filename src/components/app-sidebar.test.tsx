/** @vitest-environment happy-dom */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  usePathname: () => "/clients",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));

vi.mock("@/app/login/actions", () => ({
  logoutAction: vi.fn(),
}));

import { AppSidebar } from "@/components/app-sidebar";

describe("desktop sidebar", () => {
  it("sticks to the viewport and keeps the footer pinned while the nav scrolls", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(createElement(AppSidebar, { name: "Ada", role: "Owner", showTeam: true }));
    });

    const aside = container.querySelector("aside");
    const classes = aside?.className.split(/\s+/) ?? [];
    expect(classes).toEqual(expect.arrayContaining([
      "md:sticky",
      "md:top-0",
      "md:h-screen",
      "md:max-h-screen",
      "md:min-h-0",
      "md:self-start",
      "md:overflow-hidden",
    ]));
    // Unprefixed layout classes would pin or clip the mobile header too.
    expect(classes).not.toContain("sticky");
    expect(classes).not.toContain("top-0");
    expect(classes).not.toContain("h-screen");
    expect(classes).not.toContain("max-h-screen");
    expect(classes).not.toContain("overflow-y-auto");
    expect(classes).not.toContain("overflow-hidden");
    expect(classes).not.toContain("self-start");

    const navScroller = aside?.querySelector(".overflow-y-auto");
    expect(navScroller?.className.split(/\s+/)).toEqual(
      expect.arrayContaining(["flex-1", "min-h-0", "overflow-y-auto"]),
    );
    expect(aside?.textContent).toContain("Sign out");

    root.unmount();
    container.remove();
  });
});

describe("mobile menu", () => {
  it("closes when you click outside it", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(createElement(AppSidebar, { name: "Ada", role: "Owner", showTeam: true }));
    });

    const menu = [...document.querySelectorAll("button")].find((button) => button.textContent === "Menu") as HTMLButtonElement;
    const panel = document.getElementById(menu.getAttribute("aria-controls") ?? "");
    expect(panel?.className).toContain("hidden");

    await act(async () => {
      menu.click();
    });
    expect(panel?.className).not.toContain("hidden");

    const outside = document.createElement("button");
    outside.textContent = "Outside";
    document.body.append(outside);
    await act(async () => {
      outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    expect(panel?.className).toContain("hidden");

    root.unmount();
    container.remove();
    outside.remove();
  });
});
