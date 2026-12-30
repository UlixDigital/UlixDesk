import { describe, expect, it } from "vitest";
import { can, permissions, type Permission } from "@/lib/permissions";

const roles = ["owner", "admin", "manager", "member"] as const;

/** Who may do what. Manager is between admin and member, and never sees money. */
const allowed: Record<Permission, readonly string[]> = {
  viewFinancials: ["owner", "admin"],
  manageProjects: ["owner", "admin", "manager"],
  archiveProjects: ["owner", "admin"],
  viewAllTime: ["owner", "admin", "manager"],
  editAllTime: ["owner", "admin", "manager"],
  manageTeam: ["owner", "admin"],
  manageSettings: ["owner", "admin"],
  manageClients: ["owner", "admin"],
  onboardClients: ["owner", "admin", "manager"],
  viewDashboard: ["owner", "admin", "manager"],
  usePlanner: ["owner", "admin", "manager", "member"],
  useDesk: ["owner", "admin", "manager", "member"],
  viewSupportReports: ["owner", "admin", "manager"],
  useBoards: ["owner", "admin", "manager", "member"],
  useMyDesk: ["owner", "admin", "manager", "member"],
};

describe("can", () => {
  it("covers every permission for owner, admin, manager, and member", () => {
    expect(permissions).toEqual(Object.keys(allowed));
    for (const permission of permissions) {
      for (const role of roles) {
        expect(can({ role }, permission), `${role} ${permission}`).toBe(allowed[permission].includes(role));
      }
    }
  });

  it("denies a missing user and an unknown role", () => {
    for (const permission of permissions) {
      expect(can(null, permission)).toBe(false);
      expect(can(undefined, permission)).toBe(false);
      expect(can({ role: "" }, permission)).toBe(false);
      expect(can({ role: "guest" }, permission)).toBe(false);
    }
  });
});
