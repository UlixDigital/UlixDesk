import { can } from "@/lib/permissions";

export type AppNavLink = {
  href: string;
  label: string;
};

export type AppNavGroup = {
  id: "desk" | "support" | "financials" | "admin";
  label: string;
  items: AppNavLink[];
};

export type AppNavModel = {
  top: AppNavLink[];
  groups: AppNavGroup[];
  bottom: AppNavLink[];
};

/** Sidebar structure and role visibility. Empty groups are omitted. */
export function buildAppNav(user: { role: string } | null | undefined): AppNavModel {
  const top: AppNavLink[] = [];
  if (can(user, "viewDashboard")) top.push({ href: "/dashboard", label: "Overview" });

  const desk: AppNavLink[] = [];
  if (can(user, "useMyDesk")) desk.push({ href: "/my-desk", label: "My Desk" });
  if (can(user, "useBoards")) desk.push({ href: "/boards", label: "Projects" });
  if (can(user, "usePlanner")) desk.push({ href: "/planner", label: "Planner" });
  // Timesheets stay available to every signed-in role, matching the current sidebar.
  desk.push({ href: "/timesheets", label: "Timesheets" });

  const support: AppNavLink[] = [];
  if (can(user, "useDesk")) support.push({ href: "/desk", label: "Queue" });
  if (can(user, "viewSupportReports")) support.push({ href: "/desk/reports", label: "Insights" });

  const financials: AppNavLink[] = [];
  if (can(user, "viewFinancials")) {
    financials.push({ href: "/invoices", label: "Invoices" });
    financials.push({ href: "/quotations", label: "Quotations" });
  }

  const admin: AppNavLink[] = [
    { href: "/clients", label: "Clients" },
    { href: "/projects", label: "Project Registry" },
  ];
  if (can(user, "onboardClients")) admin.push({ href: "/onboarding", label: "Client Onboarding" });
  if (can(user, "manageTeam")) admin.push({ href: "/team", label: "Team" });
  // Reports stay available to every signed-in role, matching the current sidebar.
  admin.push({ href: "/reports", label: "Reports" });

  const groups: AppNavGroup[] = [];
  if (desk.length) groups.push({ id: "desk", label: "DESK", items: desk });
  if (support.length) groups.push({ id: "support", label: "ULIX SUPPORT", items: support });
  if (financials.length) groups.push({ id: "financials", label: "FINANCIALS", items: financials });
  if (admin.length) groups.push({ id: "admin", label: "ADMIN", items: admin });

  const bottom: AppNavLink[] = [{ href: "/settings", label: "Settings" }];

  return { top, groups, bottom };
}

export function flattenAppNav(model: AppNavModel) {
  return [...model.top, ...model.groups.flatMap((group) => group.items), ...model.bottom];
}

/** The deepest matching link, so `/desk/reports` marks Insights rather than Queue. */
export function currentAppNavHref(items: AppNavLink[], pathname: string) {
  const matches = items.filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));
  return matches.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;
}
