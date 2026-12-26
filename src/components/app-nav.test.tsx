/** @vitest-environment happy-dom */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode }) =>
    createElement("a", { href, ...props }, children),
}));

import { AppNav } from "@/components/app-nav";

function labels(container: HTMLElement) {
  return [...container.querySelectorAll("nav a")].map((link) => link.textContent?.trim() ?? "");
}

describe("primary nav order", () => {
  it("puts Planner second under Overview for owners and admins", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(createElement(AppNav, { showTeam: true, showFinancials: true, showDashboard: true }));
    });
    expect(labels(container).slice(0, 3)).toEqual(["Overview", "Planner", "Clients"]);
    expect(labels(container)).toContain("Invoices");
    expect(labels(container)).toContain("Team");
    root.unmount();
    container.remove();
  });

  it("puts Planner first for members who do not see Overview", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(AppNav, {
          showTeam: false,
          showFinancials: false,
          showDashboard: false,
        }),
      );
    });
    expect(labels(container)[0]).toBe("Planner");
    expect(labels(container)).not.toContain("Overview");
    expect(labels(container)).not.toContain("Dashboard");
    expect(labels(container)).not.toContain("Invoices");
    expect(labels(container)).not.toContain("Quotations");
    root.unmount();
    container.remove();
  });

  it("keeps Planner second for managers and hides financial links", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(AppNav, {
          showTeam: false,
          showFinancials: false,
          showDashboard: true,
        }),
      );
    });
    expect(labels(container).slice(0, 3)).toEqual(["Overview", "Planner", "Clients"]);
    expect(labels(container)).not.toContain("Invoices");
    expect(labels(container)).not.toContain("Quotations");
    expect(labels(container)).not.toContain("Team");
    root.unmount();
    container.remove();
  });
});
