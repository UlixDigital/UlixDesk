import { displayVersion, EXTENSION_VERSION_HEADER } from "./release-version";

/** The version in the loaded manifest, or "" outside the extension. */
export function installedVersion() {
  try {
    return chrome.runtime.getManifest().version;
  } catch {
    return "";
  }
}

export function versionHeaders(): Record<string, string> {
  const version = installedVersion();
  return version ? { [EXTENSION_VERSION_HEADER]: version } : {};
}

/** "v0.2.0" for the footer. The full build stays in the tooltip. */
export function showInstalledVersion(node: HTMLElement) {
  try {
    const manifest = chrome.runtime.getManifest();
    node.textContent = displayVersion(manifest.version);
    node.title = manifest.version_name ?? manifest.version;
  } catch {
    node.textContent = "";
  }
}
