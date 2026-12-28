import { EXTENSION_VERSION_HEADER, updateRequiredMessage } from "../../extension/src/release-version";
import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { extensionReleaseMetadata, extensionVersionStatus } from "@/lib/extension-release";

/**
 * 426 for an extension whose grace window has passed. Use it on routes that
 * start or create work. Stop, heartbeat, reads, and sign-in stay open so a
 * running timer can always be saved. Requests without the version header,
 * including every web app request, pass.
 */
export function extensionUpdateRefusal(request: Request, now = new Date()): Response | null {
  const state = extensionVersionStatus(request.headers.get(EXTENSION_VERSION_HEADER), now);
  if (state?.status !== "update_required") return null;
  const release = extensionReleaseMetadata(now);
  return jsonApi(
    request,
    {
      ...apiError(updateRequiredMessage(state.clientVersion, release.latestVersion), apiCodes.EXTENSION_UPDATE_REQUIRED),
      ...release,
      ...state,
    },
    426,
  );
}
