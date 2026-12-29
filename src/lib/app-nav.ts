import { can } from "@/lib/permissions";

export type AppNavLink = {
  href: string;
  label: string;
};

export type AppNavGroup = {
  id: "billing" | "admin";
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
  if (can(user, "useMyDesk")) top.push({ href: "/my-desk", label: "Desk" });
  if (can(user, "useBoards")) top.push({ href: "/boards", label: "Projects" });
  if (can(user, "usePlanner")) top.push({ href: "/planner", label: "Planner" });
  if (can(user, "useDesk")) top.push({ href: "/desk", label: "Support Queue" });

  const billing: AppNavLink[] = [];
  if (can(user, "viewFinancials")) {
    billing.push({ href: "/invoices", label: "Invoices" });
    billing.push({ href: "/quotations", label: "Quotations" });
  }
  // Reports stay available to every signed-in role, matching the current sidebar.
  billing.push({ href: "/reports", label: "Reports" });

  const admin: AppNavLink[] = [
    { href: "/clients", label: "Clients" },
    { href: "/projects", label: "Project Registry" },
  ];
  if (can(user, "onboardClients")) admin.push({ href: "/onboarding", label: "Client Onboarding" });

  const groups: AppNavGroup[] = [];
  if (billing.length) groups.push({ id: "billing", label: "Billing", items: billing });
  if (admin.length) groups.push({ id: "admin", label: "Admin", items: admin });

  const bottom: AppNavLink[] = [{ href: "/timesheets", label: "Timesheets" }];
  if (can(user, "manageTeam")) bottom.push({ href: "/team", label: "Team" });
  bottom.push({ href: "/settings", label: "Settings" });

  return { top, groups, bottom };
}

export function flattenAppNav(model: AppNavModel) {
  return [...model.top, ...model.groups.flatMap((group) => group.items), ...model.bottom];
}
