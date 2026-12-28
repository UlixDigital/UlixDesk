import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { bumpExtensionVersion, nextVersion } from "../bump-version.mjs";

const tempDirs: string[] = [];

afterAll(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("extension release metadata", () => {
  it("keeps manifest.json and release.json on the same version", async () => {
    const manifest = JSON.parse(await readFile(path.resolve("extension/manifest.json"), "utf8"));
    const release = JSON.parse(await readFile(path.resolve("extension/release.json"), "utf8"));
    expect(manifest.version).toBe(release.latestVersion);
    expect(release.latestVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(new Date(release.releasedAt).toISOString()).toBe(release.releasedAt);
  });

  it("bumps both files in one step and leaves the manifest layout alone", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "ulixdesk-bump-"));
    tempDirs.push(root);
    await mkdir(path.join(root, "extension"));
    const manifest = '{\n  "manifest_version": 3,\n  "version": "0.2.0",\n  "permissions": ["storage", "alarms"]\n}\n';
    await writeFile(path.join(root, "extension", "manifest.json"), manifest);
    await writeFile(
      path.join(root, "extension", "release.json"),
      '{ "latestVersion": "0.2.0", "releasedAt": "2027-01-01T00:00:00.000Z" }\n',
    );

    const next = bumpExtensionVersion({ root, version: "minor", releasedAt: "2027-02-01T09:00:00Z" });
    expect(next).toEqual({ latestVersion: "0.3.0", releasedAt: "2027-02-01T09:00:00.000Z" });
    expect(await readFile(path.join(root, "extension", "manifest.json"), "utf8")).toBe(
      manifest.replace("0.2.0", "0.3.0"),
    );
    expect(JSON.parse(await readFile(path.join(root, "extension", "release.json"), "utf8"))).toEqual(next);
    expect(() => bumpExtensionVersion({ root, version: "0.4.0", releasedAt: "soon" })).toThrow(/not a date/);
  });

  it("only moves the version forward", () => {
    expect(nextVersion("0.2.0", "patch")).toBe("0.2.1");
    expect(nextVersion("0.2.3", "major")).toBe("1.0.0");
    expect(nextVersion("0.2.0", "0.10.0")).toBe("0.10.0");
    expect(() => nextVersion("0.2.0", "0.2.0")).toThrow(/above/);
    expect(() => nextVersion("0.2.0", "0.1.9")).toThrow(/above/);
    expect(() => nextVersion("0.2.0", "0.3")).toThrow(/major\.minor\.patch/);
    expect(() => nextVersion("0.2.0", "v0.3.0")).toThrow(/major\.minor\.patch/);
  });
});
