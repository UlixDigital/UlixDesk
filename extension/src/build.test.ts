import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { installGuideText } from "../../src/lib/extension-install-guide.mjs";
import { buildExtension } from "../build.mjs";
import { defaultServerDocument } from "../default-server.mjs";
import { zipEntries } from "../zip.mjs";

const tempDirs: string[] = [];

afterAll(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("extension zip", () => {
  it("stamps the manifest and packs INSTALL.txt from the install guide", async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), "ulixdesk-ext-"));
    tempDirs.push(tmp);
    const builtAt = new Date("2026-10-22T08:13:00.000Z");
    const result = await buildExtension({
      dist: path.join(tmp, "dist"),
      zipPath: path.join(tmp, "ulixdesk-extension.zip"),
      metaPath: path.join(tmp, "extension-build.json"),
      builtAt,
      identity: { buildNumber: 42, commit: "abc1234def567890" },
    });
    const release = JSON.parse(await readFile(path.resolve("extension/release.json"), "utf8"));
    const built = `${release.latestVersion}.42`;

    expect(result.meta).toEqual({
      version: built,
      versionName: `${built} (abc1234)`,
      commit: "abc1234def567890",
      builtAt: "2026-10-22T08:13:00.000Z",
    });

    const source = JSON.parse(await readFile(path.resolve("extension/manifest.json"), "utf8"));
    expect(source.version).toBe(release.latestVersion);
    expect(source.version_name).toBeUndefined();

    const manifest = JSON.parse(await readFile(path.join(result.dist, "manifest.json"), "utf8"));
    expect(manifest.version).toBe(built);
    expect(manifest.version_name).toBe(`${built} (abc1234)`);
    expect(manifest.key).toBe(source.key);

    const zip = await readFile(result.zipPath);
    const entries = zipEntries(zip);
    const install = entries.find((entry) => entry.name === "INSTALL.txt");
    expect(install?.data.toString("utf8")).toBe(installGuideText());
    const packedManifest = entries.find((entry) => entry.name === "manifest.json");
    const packed = JSON.parse(packedManifest?.data.toString("utf8") ?? "{}") as {
      version?: string;
      permissions?: string[];
    };
    expect(packed.version).toBe(built);
    expect(packed.permissions).toEqual(["storage", "alarms"]);
    const background = entries.find((entry) => entry.name === "background.js");
    const script = background?.data.toString("utf8") ?? "";
    expect(script).toContain("/api/timer/heartbeat");
    expect(script).toContain("X-UlixDesk-Extension-Version");
    expect(script).toContain("ulixdesk-version-check");
    expect(script).toContain("ulixdesk-timer-heartbeat");
    expect(script).toContain("0.5");
    const baked = entries.find((entry) => entry.name === "default-server.json");
    expect(baked?.data.toString("utf8")).toBe(defaultServerDocument(""));
    expect(baked?.data.toString("utf8")).not.toContain("desk.ulixdigital.com");
  }, 60_000);
});
