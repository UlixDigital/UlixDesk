import { can } from "@/lib/permissions";

export type AppNavLink = {
  href: string;
  label: string;
};

export type AppNavGroup = {
  id: "desk" | "financials" | "admin";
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
  if (can(user, "useDesk")) desk.push({ href: "/desk", label: "Support Queue" });
  // Timesheets stay available to every signed-in role, matching the current sidebar.
  desk.push({ href: "/timesheets", label: "Timesheets" });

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
  if (financials.length) groups.push({ id: "financials", label: "FINANCIALS", items: financials });
  if (admin.length) groups.push({ id: "admin", label: "ADMIN", items: admin });

  const bottom: AppNavLink[] = [{ href: "/settings", label: "Settings" }];

  return { top, groups, bottom };
}

export function flattenAppNav(model: AppNavModel) {
  return [...model.top, ...model.groups.flatMap((group) => group.items), ...model.bottom];
}
