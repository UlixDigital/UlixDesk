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
  it("puts Overview first, groups DESK, ULIX SUPPORT, FINANCIALS, and ADMIN for owners, and keeps Settings last", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(createElement(AppNav, { role: "owner", showTeam: true, showFinancials: true, showDashboard: true }));
    });
    expect(labels(container).slice(0, 4)).toEqual(["Overview", "My Desk", "Projects", "Planner"]);
    expect(groupLabels(container)).toEqual(["DESK", "ULIX SUPPORT", "FINANCIALS", "ADMIN"]);
    expect(labels(container)).toEqual([
      "Overview",
      "My Desk",
      "Projects",
      "Planner",
      "Timesheets",
      "Queue",
      "Insights",
      "Invoices",
      "Quotations",
      "Clients",
      "Project Registry",
      "Client Onboarding",
      "Team",
      "Reports",
      "Settings",
    ]);
    const myDesk = container.querySelector('a[href="/my-desk"]');
    expect(myDesk?.getAttribute("title")).toBe("My Desk");
    expect(myDesk?.getAttribute("aria-current")).toBeNull();
    const overview = container.querySelector('a[href="/dashboard"]');
    expect(overview?.getAttribute("aria-current")).toBe("page");
    expect(overview?.getAttribute("title")).toBe("Overview");
    root.unmount();
    container.remove();
  });

  it("puts My Desk first for members, hides FINANCIALS, and keeps Reports under ADMIN", async () => {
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
    expect(labels(container).slice(0, 5)).toEqual(["My Desk", "Projects", "Planner", "Timesheets", "Queue"]);
    expect(labels(container)).not.toContain("Insights");
    expect(labels(container)).not.toContain("Overview");
    expect(labels(container)).not.toContain("Dashboard");
    expect(labels(container)).not.toContain("Invoices");
    expect(labels(container)).not.toContain("Quotations");
    expect(labels(container)).toContain("Reports");
    expect(labels(container)).toContain("Project Registry");
    expect(labels(container)).not.toContain("Client Onboarding");
    expect(groupLabels(container)).toEqual(["DESK", "ULIX SUPPORT", "ADMIN"]);
    expect(labels(container).at(-1)).toBe("Settings");
    root.unmount();
    container.remove();
  });

  it("shows managers Insights, hides FINANCIALS, and hides invoice links", async () => {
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
    expect(labels(container).slice(0, 7)).toEqual([
      "Overview",
      "My Desk",
      "Projects",
      "Planner",
      "Timesheets",
      "Queue",
      "Insights",
    ]);
    expect(labels(container)).not.toContain("Invoices");
    expect(labels(container)).not.toContain("Quotations");
    expect(labels(container)).toContain("Reports");
    expect(labels(container)).not.toContain("Team");
    expect(groupLabels(container)).toEqual(["DESK", "ULIX SUPPORT", "ADMIN"]);
    root.unmount();
    container.remove();
  });
});
