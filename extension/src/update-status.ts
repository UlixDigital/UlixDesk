import { fetchExtensionVersion, type FetchLike } from "./api";
import { releaseStatus, parseSemver } from "./release-version";
import { normalizeServerUrl } from "./server-url";

export const UPDATE_STATUS_KEY = "ulixdeskRelease";
const DEFAULT_DOWNLOAD_PATH = "/api/extension/download";

/**
 * The last release a server published. The status is worked out again on each
 * read, so the grace window can run out while the server is unreachable.
 */
export type CachedRelease = {
  serverOrigin: string;
  latestVersion: string;
  releasedAt: string;
  graceDays: number;
  downloadUrl: string;
  /** Server time minus this computer's time when it was fetched. */
  clockOffsetMs: number;
};

export type UpdateState = {
  status: "update_available" | "update_required";
  installedVersion: string;
  latestVersion: string;
  downloadUrl: string;
  remainingMs: number;
};

function originOf(serverUrl: string) {
  const parsed = normalizeServerUrl(serverUrl);
  return parsed.ok ? parsed.origin : "";
}

/** The download link always stays on the server that published it. */
function sameOriginUrl(path: unknown, origin: string) {
  const fallback = `${origin}${DEFAULT_DOWNLOAD_PATH}`;
  if (typeof path !== "string" || !path) return fallback;
  try {
    const url = new URL(path, origin);
    return url.origin === origin ? url.href : fallback;
  } catch {
    return fallback;
  }
}

/** Reads a version response or a 426 body. */
export function parseRelease(body: unknown, serverUrl: string, now = Date.now()): CachedRelease | null {
  const serverOrigin = originOf(serverUrl);
  if (!serverOrigin || !body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const { latestVersion, releasedAt, graceDays, downloadUrl, serverTime } = record;
  if (typeof latestVersion !== "string" || !parseSemver(latestVersion)) return null;
  if (typeof releasedAt !== "string" || Number.isNaN(Date.parse(releasedAt))) return null;
  if (typeof graceDays !== "number" || !Number.isFinite(graceDays) || graceDays < 0) return null;
  const serverNow = typeof serverTime === "string" ? Date.parse(serverTime) : Number.NaN;
  return {
    serverOrigin,
    latestVersion,
    releasedAt,
    graceDays,
    downloadUrl: sameOriginUrl(downloadUrl, serverOrigin),
    clockOffsetMs: Number.isNaN(serverNow) ? 0 : serverNow - now,
  };
}

/** Null when this version is current, or nothing is known about this server. */
export function evaluateUpdate(
  release: CachedRelease | null,
  installed: string,
  serverUrl: string,
  now = Date.now(),
): UpdateState | null {
  if (!release || release.serverOrigin !== originOf(serverUrl)) return null;
  const result = releaseStatus({
    clientVersion: installed,
    latestVersion: release.latestVersion,
    releasedAt: release.releasedAt,
    graceDays: release.graceDays,
    now: now + release.clockOffsetMs,
  });
  if (!result || result.status === "up_to_date") return null;
  return {
    status: result.status,
    installedVersion: installed,
    latestVersion: release.latestVersion,
    downloadUrl: release.downloadUrl,
    remainingMs: result.remainingMs,
  };
}

function isCachedRelease(value: unknown): value is CachedRelease {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.serverOrigin === "string" &&
    typeof record.latestVersion === "string" &&
    typeof record.releasedAt === "string" &&
    typeof record.graceDays === "number" &&
    typeof record.downloadUrl === "string" &&
    typeof record.clockOffsetMs === "number"
  );
}

export async function readCachedRelease(): Promise<CachedRelease | null> {
  const stored = await chrome.storage.local.get(UPDATE_STATUS_KEY);
  const value: unknown = stored[UPDATE_STATUS_KEY];
  return isCachedRelease(value) ? value : null;
}

export async function cacheRelease(release: CachedRelease | null) {
  await chrome.storage.local.set({ [UPDATE_STATUS_KEY]: release });
}

/**
 * Asks the server and caches the answer. An unreachable server keeps the cache,
 * so going offline does not lift a lockout.
 */
export async function refreshRelease(
  serverUrl: string,
  fetchImpl: FetchLike = fetch,
): Promise<CachedRelease | null> {
  const published = await fetchExtensionVersion(serverUrl, fetchImpl);
  if (!published) return readCachedRelease();
  const release = parseRelease(published.body, serverUrl);
  await cacheRelease(release);
  return release;
}
