import { describe, expect, it } from "vitest";
import { hideIdleTimerOnOwnerDashboard } from "@/lib/timer-visibility";

describe("hideIdleTimerOnOwnerDashboard", () => {
  it("hides the idle timer only for an owner on the dashboard", () => {
    expect(hideIdleTimerOnOwnerDashboard("owner", "/dashboard")).toBe(true);
    expect(hideIdleTimerOnOwnerDashboard("owner", "/dashboard/")).toBe(true);
  });

  it("keeps the timer for an owner on every other page", () => {
    expect(hideIdleTimerOnOwnerDashboard("owner", "/clients")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard("owner", "/projects")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard("owner", "/timesheets")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard("owner", "/reports")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard("owner", "/dashboard/extra")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard("owner", "/")).toBe(false);
  });

  it("keeps the timer for admin, manager, and member dashboards", () => {
    expect(hideIdleTimerOnOwnerDashboard("admin", "/dashboard")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard("manager", "/dashboard")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard("member", "/dashboard")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard(null, "/dashboard")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard(undefined, "/dashboard")).toBe(false);
    expect(hideIdleTimerOnOwnerDashboard("", "/dashboard")).toBe(false);
  });
});
