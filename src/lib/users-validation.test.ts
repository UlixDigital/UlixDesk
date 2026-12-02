import { describe, expect, it } from "vitest";
import {
  assignableRoles,
  canManageTarget,
  canManageWorkspace,
  canSeeMoney,
  isUserRole,
  roleLabel,
} from "@/lib/users-validation";

describe("manager role", () => {
  it("ranks manager between admin and member and keeps money with owners and admins", () => {
    expect(isUserRole("manager")).toBe(true);
    expect(roleLabel("manager")).toBe("Manager");
    expect(assignableRoles("owner")).toEqual(["owner", "admin", "manager", "member"]);
    expect(assignableRoles("admin")).toEqual(["admin", "manager", "member"]);
    expect(assignableRoles("manager")).toEqual([]);
    expect(assignableRoles("member")).toEqual([]);
    expect(canSeeMoney("owner")).toBe(true);
    expect(canSeeMoney("admin")).toBe(true);
    expect(canSeeMoney("manager")).toBe(false);
    expect(canSeeMoney("member")).toBe(false);
    expect(canManageWorkspace("manager")).toBe(false);
    expect(canManageWorkspace("member")).toBe(false);
    expect(canManageTarget({ id: "m", role: "manager" }, { id: "s", role: "member" })).toBe(false);
    expect(canManageTarget({ id: "a", role: "admin" }, { id: "m", role: "manager" })).toBe(true);
    expect(canManageTarget({ id: "a", role: "admin" }, { id: "o", role: "owner" })).toBe(false);
  });
});
