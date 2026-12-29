import { describe, expect, it } from "vitest";
import { buildAppNav, flattenAppNav } from "@/lib/app-nav";

describe("sidebar navigation grouping", () => {
  it("gives owners Billing and Admin groups plus Desk and Support Queue", () => {
    const nav = buildAppNav({ role: "owner" });
    expect(nav.top.map((item) => item.label)).toEqual(["Overview", "Desk", "Projects", "Planner", "Support Queue"]);
    expect(nav.groups.map((group) => group.label)).toEqual(["Billing", "Admin"]);
    expect(nav.groups[0]?.items.map((item) => item.label)).toEqual(["Invoices", "Quotations", "Reports"]);
    expect(nav.groups[1]?.items.map((item) => item.label)).toEqual([
      "Clients",
      "Project Registry",
      "Client Onboarding",
    ]);
    expect(nav.top.map((item) => item.href)).toEqual(["/dashboard", "/my-desk", "/boards", "/planner", "/desk"]);
  });

  it("lets managers see Reports only under Billing", () => {
    const nav = buildAppNav({ role: "manager" });
    expect(nav.groups.find((group) => group.id === "billing")?.items.map((item) => item.label)).toEqual(["Reports"]);
    expect(flattenAppNav(nav).map((item) => item.label)).not.toContain("Invoices");
    expect(flattenAppNav(nav).map((item) => item.label)).not.toContain("Quotations");
    expect(nav.top.map((item) => item.label)).toEqual(["Overview", "Desk", "Projects", "Planner", "Support Queue"]);
    expect(nav.groups.find((group) => group.id === "admin")?.items).toEqual([
      { href: "/clients", label: "Clients" },
      { href: "/projects", label: "Project Registry" },
      { href: "/onboarding", label: "Client Onboarding" },
    ]);
  });

  it("hides invoice pages from members and still shows Desk, Support Queue, Clients, and Reports", () => {
    const nav = buildAppNav({ role: "member" });
    const labels = flattenAppNav(nav).map((item) => item.label);
    expect(labels).toContain("Clients");
    expect(labels).toContain("Projects");
    expect(nav.top.map((item) => item.label)).toEqual(["Desk", "Projects", "Planner", "Support Queue"]);
    expect(labels).toContain("Project Registry");
    expect(labels).not.toContain("Client Onboarding");
    expect(labels).toContain("Reports");
    expect(labels).not.toContain("Invoices");
    expect(labels).not.toContain("Quotations");
    expect(labels).not.toContain("Overview");
    expect(labels).not.toContain("Team");
    expect(nav.groups.find((group) => group.id === "billing")?.items.map((item) => item.label)).toEqual(["Reports"]);
  });

  it("matches admin visibility to owner except the stored role name", () => {
    expect(flattenAppNav(buildAppNav({ role: "admin" })).map((item) => item.label)).toEqual(
      flattenAppNav(buildAppNav({ role: "owner" })).map((item) => item.label),
    );
  });
});
