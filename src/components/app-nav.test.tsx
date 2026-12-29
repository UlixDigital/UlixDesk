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

function groupLabels(container: HTMLElement) {
  return [...container.querySelectorAll("[role='group']")].map((group) => group.getAttribute("aria-label"));
}

describe("primary nav order", () => {
  it("puts Desk under Planner and groups Billing and Admin for owners", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(createElement(AppNav, { role: "owner", showTeam: true, showFinancials: true, showDashboard: true }));
    });
    expect(labels(container).slice(0, 4)).toEqual(["Overview", "Projects", "Planner", "Desk"]);
    expect(groupLabels(container)).toEqual(["Billing", "Admin"]);
    expect(labels(container)).toEqual([
      "Overview",
      "Projects",
      "Planner",
      "Desk",
      "Invoices",
      "Quotations",
      "Reports",
      "Clients",
      "Project Registry",
      "Client Onboarding",
      "Timesheets",
      "Team",
      "Settings",
    ]);
    root.unmount();
    container.remove();
  });

  it("puts Planner first for members and keeps Reports under Billing", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(AppNav, {
          role: "member",
          showTeam: false,
          showFinancials: false,
          showDashboard: false,
        }),
      );
    });
    expect(labels(container)[0]).toBe("Projects");
    expect(labels(container)).toContain("Planner");
    expect(labels(container)).toContain("Desk");
    expect(labels(container)).not.toContain("Overview");
    expect(labels(container)).not.toContain("Dashboard");
    expect(labels(container)).not.toContain("Invoices");
    expect(labels(container)).not.toContain("Quotations");
    expect(labels(container)).toContain("Reports");
    expect(labels(container)).toContain("Project Registry");
    expect(labels(container)).not.toContain("Client Onboarding");
    expect(groupLabels(container)).toEqual(["Billing", "Admin"]);
    root.unmount();
    container.remove();
  });

  it("keeps Planner second for managers and hides invoice links", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(AppNav, {
          role: "manager",
          showTeam: false,
          showFinancials: false,
          showDashboard: true,
        }),
      );
    });
    expect(labels(container).slice(0, 4)).toEqual(["Overview", "Projects", "Planner", "Desk"]);
    expect(labels(container)).not.toContain("Invoices");
    expect(labels(container)).not.toContain("Quotations");
    expect(labels(container)).toContain("Reports");
    expect(labels(container)).not.toContain("Team");
    root.unmount();
    container.remove();
  });
});
