/**
 * Workspace permissions. Owner and admin keep every existing ability.
 * Manager sits between admin and member: projects, client onboarding, and everyone's
 * time, no money, and no team, settings, rates, or invoice configuration.
 * Member stays limited to their own time and never sees money.
 */
export const permissions = [
  "viewFinancials",
  "manageProjects",
  "archiveProjects",
  "viewAllTime",
  "editAllTime",
  "manageTeam",
  "manageSettings",
  "manageClients",
  "onboardClients",
  "viewDashboard",
  "usePlanner",
  "useDesk",
  "viewSupportReports",
  "useBoards",
  "useMyDesk",
] as const;

export type Permission = (typeof permissions)[number];

const grantedTo: Record<Permission, readonly string[]> = {
  viewFinancials: ["owner", "admin"],
  manageProjects: ["owner", "admin", "manager"],
  archiveProjects: ["owner", "admin"],
  viewAllTime: ["owner", "admin", "manager"],
  editAllTime: ["owner", "admin", "manager"],
  manageTeam: ["owner", "admin"],
  manageSettings: ["owner", "admin"],
  manageClients: ["owner", "admin"],
  // Creates a client with its first projects. Editing and archiving stay on manageClients.
  onboardClients: ["owner", "admin", "manager"],
  viewDashboard: ["owner", "admin", "manager"],
  usePlanner: ["owner", "admin", "manager", "member"],
  useDesk: ["owner", "admin", "manager", "member"],
  viewSupportReports: ["owner", "admin", "manager"],
  useBoards: ["owner", "admin", "manager", "member"],
  useMyDesk: ["owner", "admin", "manager", "member"],
};

export function can(user: { role: string } | null | undefined, permission: Permission) {
  const role = user?.role ?? "";
  return grantedTo[permission].includes(role);
}
