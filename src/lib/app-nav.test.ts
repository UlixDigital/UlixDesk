import { describe, expect, it } from "vitest";
import { buildAppNav, currentAppNavHref, flattenAppNav } from "@/lib/app-nav";

describe("sidebar navigation grouping", () => {
  it("gives owners DESK, ULIX SUPPORT, FINANCIALS, and ADMIN groups", () => {
    const nav = buildAppNav({ role: "owner" });
    expect(nav.top.map((item) => item.label)).toEqual(["Overview"]);
    expect(nav.groups.map((group) => group.label)).toEqual(["DESK", "ULIX SUPPORT", "FINANCIALS", "ADMIN"]);
    expect(nav.groups[0]?.items.map((item) => item.label)).toEqual(["My Desk", "Projects", "Planner", "Timesheets"]);
    expect(nav.groups[1]?.items).toEqual([
      { href: "/desk", label: "Queue" },
      { href: "/desk/reports", label: "Insights" },
    ]);
    expect(nav.groups[2]?.items.map((item) => item.label)).toEqual(["Invoices", "Quotations"]);
    expect(nav.groups[3]?.items.map((item) => item.label)).toEqual([
      "Clients",
      "Project Registry",
      "Client Onboarding",
      "Team",
      "Reports",
    ]);
    expect(nav.bottom.map((item) => item.label)).toEqual(["Settings"]);
    expect(nav.top.map((item) => item.href)).toEqual(["/dashboard"]);
    expect(nav.groups[0]?.items.map((item) => item.href)).toEqual(["/my-desk", "/boards", "/planner", "/timesheets"]);
  });

  it("hides FINANCIALS from managers and keeps Reports under ADMIN", () => {
    const nav = buildAppNav({ role: "manager" });
    expect(nav.groups.map((group) => group.label)).toEqual(["DESK", "ULIX SUPPORT", "ADMIN"]);
    expect(nav.groups.find((group) => group.id === "financials")).toBeUndefined();
    expect(flattenAppNav(nav).map((item) => item.label)).not.toContain("Invoices");
    expect(flattenAppNav(nav).map((item) => item.label)).not.toContain("Quotations");
    expect(nav.top.map((item) => item.label)).toEqual(["Overview"]);
    expect(nav.groups.find((group) => group.id === "desk")?.items.map((item) => item.label)).toEqual([
      "My Desk",
      "Projects",
      "Planner",
      "Timesheets",
    ]);
    expect(nav.groups.find((group) => group.id === "support")?.items.map((item) => item.label)).toEqual(["Queue", "Insights"]);
    expect(nav.groups.find((group) => group.id === "admin")?.items).toEqual([
      { href: "/clients", label: "Clients" },
      { href: "/projects", label: "Project Registry" },
      { href: "/onboarding", label: "Client Onboarding" },
      { href: "/reports", label: "Reports" },
    ]);
    expect(flattenAppNav(nav).map((item) => item.label)).not.toContain("Team");
  });

  it("hides invoice pages from members and still shows My Desk, Queue, Clients, and Reports", () => {
    const nav = buildAppNav({ role: "member" });
    const labels = flattenAppNav(nav).map((item) => item.label);
    expect(labels).toContain("Clients");
    expect(labels).toContain("Projects");
    expect(nav.top.map((item) => item.label)).toEqual([]);
    expect(nav.groups.find((group) => group.id === "desk")?.items.map((item) => item.label)).toEqual([
      "My Desk",
      "Projects",
      "Planner",
      "Timesheets",
    ]);
    expect(nav.groups.find((group) => group.id === "support")?.items.map((item) => item.label)).toEqual(["Queue"]);
    expect(labels).not.toContain("Insights");
    expect(labels).toContain("Project Registry");
    expect(labels).not.toContain("Client Onboarding");
    expect(labels).toContain("Reports");
    expect(labels).not.toContain("Invoices");
    expect(labels).not.toContain("Quotations");
    expect(labels).not.toContain("Overview");
    expect(labels).not.toContain("Team");
    expect(nav.groups.map((group) => group.label)).toEqual(["DESK", "ULIX SUPPORT", "ADMIN"]);
    expect(nav.groups.find((group) => group.id === "admin")?.items.map((item) => item.label)).toEqual([
      "Clients",
      "Project Registry",
      "Reports",
    ]);
  });

  it("matches admin visibility to owner except the stored role name", () => {
    expect(flattenAppNav(buildAppNav({ role: "admin" })).map((item) => item.label)).toEqual(
      flattenAppNav(buildAppNav({ role: "owner" })).map((item) => item.label),
    );
    expect(buildAppNav({ role: "admin" }).groups.map((group) => group.label)).toEqual([
      "DESK",
      "ULIX SUPPORT",
      "FINANCIALS",
      "ADMIN",
    ]);
  });

  it("marks only the deepest matching link as current", () => {
    const items = flattenAppNav(buildAppNav({ role: "owner" }));
    expect(currentAppNavHref(items, "/desk/reports")).toBe("/desk/reports");
    expect(currentAppNavHref(items, "/desk")).toBe("/desk");
    expect(currentAppNavHref(items, "/desk/abc123")).toBe("/desk");
    expect(currentAppNavHref(items, "/reports/budgets")).toBe("/reports");
    expect(currentAppNavHref(items, "/help/extension")).toBeNull();
  });
});
