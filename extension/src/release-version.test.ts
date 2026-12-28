import { describe, expect, it } from "vitest";
import {
  compareSemver,
  DAY_MS,
  displayVersion,
  GRACE_DAYS,
  HOUR_MS,
  parseSemver,
  releaseStatus,
  remainingLabel,
  updateAvailableMessage,
  updateRequiredMessage,
} from "./release-version";

const releasedAt = "2027-01-10T12:00:00.000Z";
const released = Date.parse(releasedAt);

function statusAt(clientVersion: unknown, offsetMs: number) {
  return releaseStatus({
    clientVersion,
    latestVersion: "0.2.0",
    releasedAt,
    graceDays: GRACE_DAYS,
    now: released + offsetMs,
  });
}

describe("extension semver", () => {
  it("compares major.minor.patch numerically", () => {
    expect(compareSemver("0.1.0", "0.2.0")).toBe(-1);
    expect(compareSemver("0.2.0", "0.2.0")).toBe(0);
    expect(compareSemver("0.10.0", "0.2.0")).toBe(1);
    expect(compareSemver("1.0.0", "0.99.99")).toBe(1);
    expect(compareSemver("0.2.1", "0.2.0")).toBe(1);
  });

  it("ignores a leading v, Chrome's build number, and prerelease or build suffixes", () => {
    expect(parseSemver("v0.2.0")).toEqual([0, 2, 0]);
    expect(parseSemver(" 0.2.0.417 ")).toEqual([0, 2, 0]);
    expect(parseSemver("0.2.0-beta.1")).toEqual([0, 2, 0]);
    expect(parseSemver("0.2.0+abc1234")).toEqual([0, 2, 0]);
    expect(compareSemver("0.2.0.1", "0.2.0.999")).toBe(0);
    expect(displayVersion("0.2.0.417")).toBe("v0.2.0");
  });

  it("returns null for invalid or missing versions", () => {
    for (const value of ["", "nope", "0.2", "1", "0.2.0.1.2", "0..1", "0.2.x", "0.2.0 (abc1234)", null, undefined, 2]) {
      expect(parseSemver(value), String(value)).toBeNull();
    }
    expect(compareSemver("nope", "0.2.0")).toBeNull();
    expect(compareSemver("0.2.0", undefined)).toBeNull();
    expect(displayVersion("nope")).toBe("");
  });
});

describe("3-day grace window", () => {
  it("keeps a current or newer version up to date at any age", () => {
    expect(statusAt("0.2.0", 30 * DAY_MS)?.status).toBe("up_to_date");
    expect(statusAt("0.2.0.88", 30 * DAY_MS)?.status).toBe("up_to_date");
    expect(statusAt("0.10.0", 30 * DAY_MS)?.status).toBe("up_to_date");
  });

  it("warns an older version from day 0 up to the last millisecond of day 3", () => {
    expect(statusAt("0.1.0", 0)).toEqual({
      status: "update_available",
      expiresAt: new Date(released + 3 * DAY_MS),
      remainingMs: 3 * DAY_MS,
    });
    expect(statusAt("0.1.0", DAY_MS)?.remainingMs).toBe(2 * DAY_MS);
    expect(statusAt("0.1.0", 3 * DAY_MS - 1)?.status).toBe("update_available");
  });

  it("requires the update from exactly releasedAt + 3 days", () => {
    expect(statusAt("0.1.0", 3 * DAY_MS)).toMatchObject({ status: "update_required", remainingMs: 0 });
    expect(statusAt("0.1.0", 90 * DAY_MS)?.status).toBe("update_required");
  });

  it("gives an unreadable version no status, so it is never locked out", () => {
    expect(statusAt("garbage", 90 * DAY_MS)).toBeNull();
    expect(statusAt(null, 90 * DAY_MS)).toBeNull();
  });

  it("counts whole days, then hours, without overstating the time left", () => {
    expect(remainingLabel(3 * DAY_MS)).toBe("3 days");
    expect(remainingLabel(3 * DAY_MS - 1)).toBe("2 days");
    expect(remainingLabel(DAY_MS)).toBe("1 day");
    expect(remainingLabel(DAY_MS - 1)).toBe("24 hours");
    expect(remainingLabel(5 * HOUR_MS)).toBe("5 hours");
    expect(remainingLabel(1)).toBe("1 hour");
  });

  it("builds the banner and lockout copy", () => {
    expect(updateAvailableMessage("0.3.0", 2 * DAY_MS)).toBe("Update available (v0.3.0) — please update within 2 days");
    expect(updateRequiredMessage("0.1.0.42", "0.2.0")).toBe(
      "Update required — your extension (v0.1.0) is out of date. Install v0.2.0 to continue.",
    );
  });
});
