import release from "../../extension/release.json";
import {
  DAY_MS,
  EXTENSION_VERSION_HEADER,
  GRACE_DAYS,
  HOUR_MS,
  parseSemver,
  releaseStatus,
} from "../../extension/src/release-version";

export const EXTENSION_DOWNLOAD_PATH = "/api/extension/download";
export const LATEST_VERSION_HEADER = "X-UlixDesk-Extension-Latest-Version";
export const VERSION_STATUS_HEADER = "X-UlixDesk-Extension-Status";

export function extensionReleaseMetadata(now = new Date()) {
  return {
    latestVersion: release.latestVersion,
    releasedAt: release.releasedAt,
    graceDays: GRACE_DAYS,
    downloadUrl: EXTENSION_DOWNLOAD_PATH,
    /** Lets the extension correct for a wrong computer clock. */
    serverTime: now.toISOString(),
  };
}

/** Null when no version was sent or it can't be read. */
export function extensionVersionStatus(clientVersion: string | null | undefined, now = new Date()) {
  const trimmed = clientVersion?.trim() ?? "";
  if (!parseSemver(trimmed)) return null;
  const result = releaseStatus({
    clientVersion: trimmed,
    latestVersion: release.latestVersion,
    releasedAt: release.releasedAt,
    graceDays: GRACE_DAYS,
    now: now.getTime(),
  });
  if (!result) return null;
  return {
    status: result.status,
    expiresAt: result.expiresAt.toISOString(),
    clientVersion: trimmed,
    ...(result.status === "update_available"
      ? {
          remainingHours: Math.ceil(result.remainingMs / HOUR_MS),
          remainingDays: Math.floor(result.remainingMs / DAY_MS),
        }
      : {}),
  };
}

/** Extra headers for API responses to the extension. Web requests get none. */
export function extensionStatusHeaders(request: Request, now = new Date()): Record<string, string> {
  const status = extensionVersionStatus(request.headers.get(EXTENSION_VERSION_HEADER), now);
  if (!status) return {};
  return {
    [LATEST_VERSION_HEADER]: release.latestVersion,
    [VERSION_STATUS_HEADER]: status.status,
  };
}
