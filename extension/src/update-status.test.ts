import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FetchLike } from "./api";
import { DAY_MS, HOUR_MS } from "./release-version";
import { evaluateUpdate, parseRelease, readCachedRelease, refreshRelease, UPDATE_STATUS_KEY } from "./update-status";

const server = "http://127.0.0.1:3000";
const releasedAt = "2027-01-10T12:00:00.000Z";
const released = Date.parse(releasedAt);
const body = {
  latestVersion: "0.2.0",
  releasedAt,
  graceDays: 3,
  downloadUrl: "/api/extension/download",
};

const store: Record<string, unknown> = {};

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  vi.stubGlobal("chrome", {
    runtime: { getManifest: () => ({ version: "0.1.0.7" }) },
    storage: {
      local: {
        get: async (key: string) => ({ [key]: store[key] }),
        set: async (items: Record<string, unknown>) => {
          Object.assign(store, items);
        },
      },
    },
  });
});

function published(payload: unknown, status = 200): FetchLike {
  return async () => new Response(JSON.stringify(payload), { status });
}

describe("cached extension release", () => {
  it("moves from available to required on its own clock, even offline", () => {
    const release = parseRelease(body, server, released);
    expect(evaluateUpdate(release, "0.1.0", server, released)).toEqual({
      status: "update_available",
      installedVersion: "0.1.0",
      latestVersion: "0.2.0",
      downloadUrl: `${server}/api/extension/download`,
      remainingMs: 3 * DAY_MS,
    });
    expect(evaluateUpdate(release, "0.1.0", server, released + 3 * DAY_MS)?.status).toBe("update_required");
  });

  it("clears as soon as the installed version catches up", () => {
    const release = parseRelease(body, server, released);
    expect(evaluateUpdate(release, "0.2.0.9", server, released + 30 * DAY_MS)).toBeNull();
    expect(evaluateUpdate(release, "", server, released + 30 * DAY_MS)).toBeNull();
    expect(evaluateUpdate(null, "0.1.0", server)).toBeNull();
  });

  it("ignores what another server published", () => {
    const release = parseRelease(body, server, released);
    expect(evaluateUpdate(release, "0.1.0", "https://desk.example.com", released + 30 * DAY_MS)).toBeNull();
  });

  it("uses the server's time when this computer's clock is wrong", () => {
    const fast = released + 10 * DAY_MS;
    const release = parseRelease({ ...body, serverTime: new Date(released + HOUR_MS).toISOString() }, server, fast);
    expect(evaluateUpdate(release, "0.1.0", server, fast)?.status).toBe("update_available");
  });

  it("keeps the download link on the server that published it", () => {
    for (const downloadUrl of ["https://evil.test/x.zip", "//evil.test/x.zip", "javascript:alert(1)", "", 5]) {
      expect(parseRelease({ ...body, downloadUrl }, server)?.downloadUrl).toBe(`${server}/api/extension/download`);
    }
  });

  it("rejects a response without a usable release", () => {
    expect(parseRelease({ version: "0.1.0.8", builtAt: releasedAt }, server)).toBeNull();
    expect(parseRelease({ ...body, latestVersion: "soon" }, server)).toBeNull();
    expect(parseRelease({ ...body, releasedAt: "never" }, server)).toBeNull();
    expect(parseRelease({ ...body, graceDays: "3" }, server)).toBeNull();
    expect(parseRelease(body, "not a url")).toBeNull();
  });

  it("caches the answer, keeps it while unreachable, and drops it for a server without releases", async () => {
    await refreshRelease(server, published(body));
    expect(await readCachedRelease()).toMatchObject({ serverOrigin: server, latestVersion: "0.2.0" });

    const offline: FetchLike = async () => {
      throw new Error("offline");
    };
    expect(await refreshRelease(server, offline)).toMatchObject({ latestVersion: "0.2.0" });
    expect(await refreshRelease(server, published({ error: "boom" }, 500))).toMatchObject({ latestVersion: "0.2.0" });

    expect(await refreshRelease(server, published({ available: false }, 404))).toBeNull();
    expect(store[UPDATE_STATUS_KEY]).toBeNull();
  });
});
