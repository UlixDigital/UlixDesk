import { jsonApi, optionsResponse } from "@/lib/api-auth";
import { readExtensionBuild } from "@/lib/extension-artifact";
import { extensionReleaseMetadata, extensionVersionStatus } from "@/lib/extension-release";
import { EXTENSION_VERSION_HEADER } from "../../../../../extension/src/release-version";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function GET(request: Request) {
  const now = new Date();
  const clientVersion =
    request.headers.get(EXTENSION_VERSION_HEADER) ?? new URL(request.url).searchParams.get("version");
  const release = {
    ...extensionReleaseMetadata(now),
    ...extensionVersionStatus(clientVersion, now),
  };

  const build = await readExtensionBuild();
  if (!build) {
    return jsonApi(request, { available: false, ...release }, 404);
  }
  return jsonApi(request, {
    available: true,
    version: build.version,
    versionName: build.versionName,
    builtAt: build.builtAt,
    commit: build.commit,
    ...release,
  });
}
