import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as extensionVersion } from "@/app/api/extension/version/route";
import { POST as signIn } from "@/app/api/extension/session/route";
import { GET as listProjects } from "@/app/api/projects/route";
import { POST as createTodoRoute } from "@/app/api/todos/route";
import { POST as heartbeat } from "@/app/api/timer/heartbeat/route";
import { GET as getTimer } from "@/app/api/timer/route";
import { OPTIONS as startOptions, POST as startRoute } from "@/app/api/timer/start/route";
import { POST as stopRoute } from "@/app/api/timer/stop/route";
import { apiCodes } from "@/lib/api-errors";
import { prisma } from "@/lib/db";
import { createExtensionSession } from "@/lib/extension-session";
import { createProject } from "@/lib/projects";
import { resetLoginRateLimits } from "@/lib/rate-limit";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { createSession } from "@/lib/session";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { createTestUser } from "@/lib/test-actor";
import release from "../../../extension/release.json";

const extensionOrigin = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
const VERSION_HEADER = "X-UlixDesk-Extension-Version";
const DAY = 24 * 60 * 60 * 1000;
const released = Date.parse(release.releasedAt);
const expiresAt = new Date(released + 3 * DAY).toISOString();
const OLD = "0.1.0.42";

let userId = "";
let projectId = "";

beforeEach(async () => {
  resetLoginRateLimits();
  await resetTestDatabase();
  const user = await createTestUser("member", "versions@ulix.test");
  userId = user.id;
  projectId = (await createProject({ name: "Website", description: null, clientId: null, billable: true })).id;
  vi.useFakeTimers({ toFake: ["Date"] });
  at(0);
});

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await prisma.$disconnect();
});

/** Moves the clock relative to the published releasedAt. */
function at(offsetMs: number) {
  vi.setSystemTime(released + offsetMs);
}

async function extensionHeaders(version: string | null) {
  const { accessToken } = await createExtensionSession({ userId, label: "Chrome on Linux" });
  const headers = new Headers({
    authorization: `Bearer ${accessToken}`,
    "content-type": "application/json",
    origin: extensionOrigin,
  });
  if (version !== null) headers.set(VERSION_HEADER, version);
  return headers;
}

async function call(
  route: (request: Request) => Promise<Response>,
  path: string,
  version: string | null,
  body?: unknown,
) {
  return route(
    new Request(`http://127.0.0.1:3000${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: await extensionHeaders(version),
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

function start(version: string | null) {
  return call(startRoute, "/api/timer/start", version, { projectId, note: "" });
}

async function published(query = "", version?: string) {
  const response = await extensionVersion(
    new Request(`http://127.0.0.1:3000/api/extension/version${query}`, {
      headers: version ? { [VERSION_HEADER]: version } : {},
    }),
  );
  return { response, body: await response.json() };
}

describe("GET /api/extension/version", () => {
  it("publishes the release metadata without computed fields for an anonymous caller", async () => {
    const { body } = await published();
    expect(body).toMatchObject({
      latestVersion: release.latestVersion,
      releasedAt: release.releasedAt,
      graceDays: 3,
      downloadUrl: "/api/extension/download",
      serverTime: release.releasedAt,
    });
    for (const field of ["status", "expiresAt", "clientVersion", "remainingHours", "remainingDays"]) {
      expect(body).not.toHaveProperty(field);
    }
  });

  it("reports the status for a version sent in the header or the query", async () => {
    at(DAY);
    const fromQuery = await published("?version=v0.1.0");
    expect(fromQuery.body).toMatchObject({
      status: "update_available",
      clientVersion: "v0.1.0",
      expiresAt,
      remainingHours: 48,
      remainingDays: 2,
    });

    const current = await published("?version=0.1.0", release.latestVersion);
    expect(current.body).toMatchObject({ status: "up_to_date", clientVersion: release.latestVersion });
    expect(current.body).not.toHaveProperty("remainingHours");

    at(3 * DAY);
    const expired = await published("", OLD);
    expect(expired.response.status).toBeLessThan(426);
    expect(expired.body).toMatchObject({ status: "update_required", clientVersion: OLD, expiresAt });
    expect(expired.body).not.toHaveProperty("remainingDays");
    expect(expired.response.headers.get("x-ulixdesk-extension-status")).toBe("update_required");
  });

  it("gives no status for a version it can't read", async () => {
    at(30 * DAY);
    const { body } = await published("?version=not-a-version");
    expect(body).not.toHaveProperty("status");
    expect(body).not.toHaveProperty("clientVersion");
  });
});

describe("426 enforcement", () => {
  it("lets an older version work during the grace window and labels the response", async () => {
    at(3 * DAY - 60_000);
    const started = await start(OLD);
    expect(started.status).toBe(201);
    expect(started.headers.get("x-ulixdesk-extension-status")).toBe("update_available");
    expect(started.headers.get("x-ulixdesk-extension-latest-version")).toBe(release.latestVersion);
    expect(started.headers.get("access-control-expose-headers")).toContain("X-UlixDesk-Extension-Status");
  });

  it("refuses start and to-do creation once expired", async () => {
    at(3 * DAY);
    const started = await start(OLD);
    expect(started.status).toBe(426);
    expect(started.headers.get("access-control-allow-origin")).toBe(extensionOrigin);
    expect(await started.json()).toEqual({
      error: `Update required — your extension (v0.1.0) is out of date. Install v${release.latestVersion} to continue.`,
      code: apiCodes.EXTENSION_UPDATE_REQUIRED,
      latestVersion: release.latestVersion,
      releasedAt: release.releasedAt,
      graceDays: 3,
      downloadUrl: "/api/extension/download",
      serverTime: expiresAt,
      status: "update_required",
      expiresAt,
      clientVersion: OLD,
    });

    const todo = await call(createTodoRoute, "/api/todos", OLD, { projectId, title: "Blocked" });
    expect(todo.status).toBe(426);
    expect((await todo.json()).code).toBe(apiCodes.EXTENSION_UPDATE_REQUIRED);
    expect(await prisma.timeEntry.count()).toBe(0);
    expect(await prisma.todo.count()).toBe(0);
  });

  it("still reads, heartbeats, and stops a timer that was running when it expired", async () => {
    at(3 * DAY - 60_000);
    expect((await start(OLD)).status).toBe(201);

    at(3 * DAY + 60_000);
    expect((await call(listProjects, "/api/projects", OLD)).status).toBe(200);
    expect((await (await call(getTimer, "/api/timer", OLD)).json()).timer).toMatchObject({ projectId });
    const beat = await call(heartbeat, "/api/timer/heartbeat", OLD, {});
    expect(beat.status).toBe(200);
    expect((await beat.json()).timer).toMatchObject({ projectId });

    const stopped = await call(stopRoute, "/api/timer/stop", OLD, {});
    expect(stopped.status).toBe(200);
    expect((await stopped.json()).entry.durationMs).toBe(120_000);
    expect(await prisma.timeEntry.count({ where: { endedAt: null } })).toBe(0);
  });

  it("still lets an expired extension sign in, so it can reach a running timer", async () => {
    at(30 * DAY);
    const response = await signIn(
      new Request("http://127.0.0.1:3000/api/extension/session", {
        method: "POST",
        headers: { "content-type": "application/json", origin: extensionOrigin, [VERSION_HEADER]: OLD },
        body: JSON.stringify({ email: "versions@ulix.test", password: "test-password-10" }),
      }),
    );
    expect(response.status).toBe(201);
  });

  it("starts for a current version long after the release", async () => {
    at(30 * DAY);
    const started = await start(`${release.latestVersion}.5`);
    expect(started.status).toBe(201);
    expect(started.headers.get("x-ulixdesk-extension-status")).toBe("up_to_date");
  });

  it("leaves requests without a readable version header alone", async () => {
    at(30 * DAY);
    const { cookie } = await createSession(userId);
    const web = await startRoute(
      new Request("http://127.0.0.1:3000/api/timer/start", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: `${SESSION_COOKIE}=${cookie}` },
        body: JSON.stringify({ projectId }),
      }),
    );
    expect(web.status).toBe(201);
    expect(web.headers.get("x-ulixdesk-extension-status")).toBeNull();
    await prisma.runningTimer.deleteMany();
    await prisma.timeEntry.deleteMany();

    expect((await start("garbage")).status).toBe(201);
  });

  it("allows the version header in the CORS preflight", () => {
    const response = startOptions(
      new Request("http://127.0.0.1:3000/api/timer/start", { method: "OPTIONS", headers: { origin: extensionOrigin } }),
    );
    expect(response.headers.get("access-control-allow-headers")).toContain(VERSION_HEADER);
  });
});
