/**
 * One step for an extension release:
 *   node extension/bump-version.mjs <patch|minor|major|x.y.z> [--released-at <ISO-8601>]
 * Writes extension/manifest.json and extension/release.json together.
 * releasedAt starts the 3-day update window. It defaults to now.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PLAIN_VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const CHROME_PART_MAX = 65535;
const MANIFEST_VERSION_LINE = /^(\s*"version":\s*")[^"]*(")/m;

function parts(version) {
  if (!PLAIN_VERSION.test(version)) {
    throw new Error(`Version must be major.minor.patch, got ${version}.`);
  }
  const numbers = version.split(".").map(Number);
  if (numbers.some((part) => part > CHROME_PART_MAX)) {
    throw new Error(`Version part is above ${CHROME_PART_MAX}: ${version}.`);
  }
  return numbers;
}

export function nextVersion(current, request) {
  const [major, minor, patch] = parts(current);
  if (request === "major") return `${major + 1}.0.0`;
  if (request === "minor") return `${major}.${minor + 1}.0`;
  if (request === "patch") return `${major}.${minor}.${patch + 1}`;
  const wanted = parts(request);
  const previous = [major, minor, patch];
  const changed = wanted.findIndex((part, index) => part !== previous[index]);
  if (changed === -1 || wanted[changed] < previous[changed]) {
    throw new Error(`New version ${request} must be above ${current}.`);
  }
  return request;
}

export function bumpExtensionVersion({ root = process.cwd(), version, releasedAt = new Date() }) {
  const manifestPath = path.join(root, "extension", "manifest.json");
  const releasePath = path.join(root, "extension", "release.json");
  const released = new Date(releasedAt);
  if (Number.isNaN(released.getTime())) throw new Error(`releasedAt is not a date: ${releasedAt}.`);

  const release = JSON.parse(readFileSync(releasePath, "utf8"));
  const latestVersion = nextVersion(release.latestVersion, version);
  const manifest = readFileSync(manifestPath, "utf8");
  if (!MANIFEST_VERSION_LINE.test(manifest)) throw new Error("manifest.json has no version line.");

  const next = { latestVersion, releasedAt: released.toISOString() };
  writeFileSync(manifestPath, manifest.replace(MANIFEST_VERSION_LINE, `$1${latestVersion}$2`));
  writeFileSync(releasePath, `${JSON.stringify(next, null, 2)}\n`);
  return next;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const [version, flag, releasedAt] = process.argv.slice(2);
  if (!version || (flag && (flag !== "--released-at" || !releasedAt))) {
    console.error("Usage: node extension/bump-version.mjs <patch|minor|major|x.y.z> [--released-at <ISO-8601>]");
    process.exit(1);
  }
  const next = bumpExtensionVersion({ version, releasedAt: releasedAt ?? new Date() });
  console.log(`Extension ${next.latestVersion}, released ${next.releasedAt}.`);
}
