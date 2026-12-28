/**
 * Release rules shared by the extension and the server. No chrome or Node APIs,
 * so both bundles can import it.
 */

export const EXTENSION_VERSION_HEADER = "X-UlixDesk-Extension-Version";
export const UPDATE_REQUIRED_CODE = "EXTENSION_UPDATE_REQUIRED";
export const GRACE_DAYS = 3;

export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export type Semver = [number, number, number];
export type VersionStatus = "up_to_date" | "update_available" | "update_required";

/**
 * major.minor.patch with an optional leading "v". Chrome's fourth build number
 * and any "-prerelease" or "+build" suffix are ignored. Anything else is null.
 */
const SEMVER = /^v?(\d{1,9})\.(\d{1,9})\.(\d{1,9})(?:\.\d{1,9})?(?:[-+][0-9A-Za-z.+-]{0,64})?$/i;

export function parseSemver(value: unknown): Semver | null {
  if (typeof value !== "string") return null;
  const match = SEMVER.exec(value.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** -1, 0, or 1. Null when either side is not a version. */
export function compareSemver(left: unknown, right: unknown): -1 | 0 | 1 | null {
  const a = parseSemver(left);
  const b = parseSemver(right);
  if (!a || !b) return null;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] > b[index]) return 1;
    if (a[index] < b[index]) return -1;
  }
  return 0;
}

export function displayVersion(value: string) {
  const parsed = parseSemver(value);
  return parsed ? `v${parsed.join(".")}` : "";
}

export type ReleaseStatus = {
  status: VersionStatus;
  expiresAt: Date;
  /** Time left in the grace window. Zero once it has passed. */
  remainingMs: number;
};

/**
 * An older version may keep working until releasedAt + graceDays. A version
 * that can't be read gets no status, so it is never locked out.
 */
export function releaseStatus(input: {
  clientVersion: unknown;
  latestVersion: string;
  releasedAt: string;
  graceDays: number;
  now: number;
}): ReleaseStatus | null {
  const order = compareSemver(input.clientVersion, input.latestVersion);
  const released = Date.parse(input.releasedAt);
  if (order === null || Number.isNaN(released)) return null;
  const expiresAt = new Date(released + input.graceDays * DAY_MS);
  const remainingMs = Math.max(0, expiresAt.getTime() - input.now);
  if (order >= 0) return { status: "up_to_date", expiresAt, remainingMs };
  return { status: remainingMs > 0 ? "update_available" : "update_required", expiresAt, remainingMs };
}

/** Whole days while at least one is left, otherwise hours. Days never round up. */
export function remainingLabel(remainingMs: number) {
  if (remainingMs >= DAY_MS) return plural(Math.floor(remainingMs / DAY_MS), "day");
  return plural(Math.max(1, Math.ceil(remainingMs / HOUR_MS)), "hour");
}

function plural(count: number, unit: string) {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

export function updateAvailableMessage(latestVersion: string, remainingMs: number) {
  return `Update available (${displayVersion(latestVersion)}) — please update within ${remainingLabel(remainingMs)}`;
}

export function updateRequiredMessage(clientVersion: string, latestVersion: string) {
  return `Update required — your extension (${displayVersion(clientVersion)}) is out of date. Install ${displayVersion(latestVersion)} to continue.`;
}
