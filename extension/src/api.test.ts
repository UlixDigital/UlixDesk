import { describe, expect, it, vi } from "vitest";
import { timeCopy } from "@/lib/time-copy";
import { tokenCopy } from "@/lib/token-copy";
import { popupCopy } from "./copy";
import {
  createTodo,
  fetchExtensionVersion,
  fetchProjects,
  fetchTimer,
  fetchTodos,
  requestExtensionSignIn,
  heartbeatTimer,
  saveTimerNote,
  startTimer,
  stopTimer,
  type FetchLike,
} from "./api";

const config = { serverUrl: "http://127.0.0.1:3000/", token: "ulixdesk_secret" };
const timer = {
  id: "timer-1",
  projectId: "website",
  projectName: "Website",
  clientName: "Acme",
  startedAt: "2026-10-10T05:00:00.000Z",
  billable: true,
  note: null,
  source: "timer",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("extension API client", () => {
  it("sends the bearer token only to the server origin", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, init });
      expect(url).not.toContain(config.token);
      expect(JSON.stringify(init?.body ?? "")).not.toContain("Bearer");
      return jsonResponse({ projects: [] });
    };
    const result = await fetchProjects(config, fetchImpl);
    expect(result).toEqual({ ok: true, projects: [] });
    expect(calls[0]?.url).toBe("http://127.0.0.1:3000/api/projects");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${config.token}`);
    expect(calls[0]?.init?.credentials).toBe("omit");
  });

  it("maps connection failures without calling the network when it cannot", async () => {
    const fetchImpl: FetchLike = async () => {
      throw new Error("offline");
    };
    expect(await fetchProjects({ serverUrl: "", token: "" }, fetchImpl)).toEqual({
      ok: false,
      reason: "not-configured",
    });
    expect(await fetchProjects({ serverUrl: "notaurl", token: "token" }, fetchImpl)).toEqual({
      ok: false,
      reason: "invalid-url",
    });
    expect(await fetchTimer(config, fetchImpl)).toEqual({ ok: false, reason: "unreachable" });
  });

  it("treats 401 as an invalid token and an archived project as its own result", async () => {
    const unauthorized: FetchLike = async () =>
      jsonResponse({ error: tokenCopy.tokenRejected }, 401);
    expect(await fetchTimer(config, unauthorized)).toMatchObject({
      ok: false,
      reason: "unauthorized",
    });

    const archived: FetchLike = async () =>
      jsonResponse({ error: timeCopy.projectInactive, code: "PROJECT_ARCHIVED" }, 400);
    expect(await startTimer(config, "old", "", archived)).toEqual({
      ok: false,
      reason: "archived",
      message: timeCopy.projectInactive,
    });

    const missing: FetchLike = async () =>
      jsonResponse({ error: "That project no longer exists.", code: "PROJECT_NOT_FOUND" }, 404);
    expect(await startTimer(config, "gone", "", missing)).toEqual({
      ok: false,
      reason: "missing",
      message: popupCopy.projectMissing,
    });

    const archivedWithoutCode: FetchLike = async () =>
      jsonResponse({ error: timeCopy.projectInactive }, 400);
    expect(await startTimer(config, "old", "", archivedWithoutCode)).toMatchObject({
      ok: false,
      reason: "http",
    });

    const running: FetchLike = async () =>
      jsonResponse({ error: timeCopy.timerAlready, code: "ALREADY_RUNNING", timer }, 409);
    expect(await startTimer(config, "website", "Note", running)).toEqual({
      ok: false,
      reason: "already-running",
      timer,
      message: timeCopy.timerAlready,
    });

    const budget: FetchLike = async () =>
      jsonResponse({ error: timeCopy.budgetReached, code: "BUDGET_REACHED" }, 409);
    expect(await startTimer(config, "website", "", budget)).toEqual({
      ok: false,
      reason: "budget",
      message: timeCopy.budgetReached,
    });

    const warned: FetchLike = async () =>
      jsonResponse({ timer, warnings: ["This budget has used 83.3% (alert at 80%)."] }, 201);
    expect(await startTimer(config, "website", "", warned)).toEqual({
      ok: true,
      timer,
      warnings: ["This budget has used 83.3% (alert at 80%)."],
    });
  });

  it("names the timer it stops and reads back the saved entry", async () => {
    const entry = { id: "entry-1", projectName: "Website", durationMs: 3_600_000, note: null };
    const sent: Array<[string, unknown]> = [];
    const respond = async (url: string, init?: RequestInit) => {
      sent.push([url, JSON.parse(String(init?.body))]);
      return jsonResponse({ entry, warnings: [] });
    };
    expect(await stopTimer(config, respond, "entry-1")).toEqual({ ok: true, warnings: [], entry });
    const note = { entryId: "entry-1", note: "Done", baseNote: "" };
    expect(await saveTimerNote(config, note, respond)).toEqual({ ok: true, entry });
    expect(sent).toEqual([
      ["http://127.0.0.1:3000/api/timer/stop", { entryId: "entry-1" }],
      ["http://127.0.0.1:3000/api/timer/note", note],
    ]);
  });

  it("reads a timer and a stopped entry", async () => {
    const current: FetchLike = async () => jsonResponse({ timer });
    expect(await fetchTimer(config, current)).toEqual({ ok: true, timer });

    const idle: FetchLike = async () => jsonResponse({ timer: null });
    expect(await fetchTimer(config, idle)).toEqual({ ok: true, timer: null });

    const stopped: FetchLike = async () =>
      jsonResponse({ entry: { id: "timer-1" }, warnings: [timeCopy.overlap] });
    expect(await stopTimer(config, stopped)).toEqual({ ok: true, warnings: [timeCopy.overlap] });

    const tooShort: FetchLike = async () =>
      jsonResponse({ error: timeCopy.timerShort, code: "TOO_SHORT" }, 409);
    expect(await stopTimer(config, tooShort)).toEqual({
      ok: false,
      reason: "too-short",
      message: timeCopy.timerShort,
    });

    const notRunning: FetchLike = async () =>
      jsonResponse({ error: timeCopy.timerNone, code: "NOT_RUNNING" }, 404);
    const calls: string[] = [];
    const beat: FetchLike = async (url, init) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      expect(init?.body).toBe("{}");
      return jsonResponse({ timer });
    };
    expect(await heartbeatTimer(config, beat)).toEqual({ ok: true, running: true });
    expect(calls).toEqual(["POST http://127.0.0.1:3000/api/timer/heartbeat"]);

    const idleBeat: FetchLike = async () => jsonResponse({ timer: null });
    expect(await heartbeatTimer(config, idleBeat)).toEqual({ ok: true, running: false });

    const badBeat: FetchLike = async () => jsonResponse({ ok: true });
    expect(await heartbeatTimer(config, badBeat)).toMatchObject({ ok: false, reason: "invalid-response" });

    expect(await stopTimer(config, notRunning)).toEqual({
      ok: false,
      reason: "not-running",
      message: timeCopy.timerNone,
    });

    const statusOnly: FetchLike = async () => jsonResponse({ error: timeCopy.timerShort }, 409);
    expect(await stopTimer(config, statusOnly)).toMatchObject({ ok: false, reason: "http" });
  });

  it("posts the password once and does not put it on the URL or in the saved session", async () => {
    const password = "local-owner-password";
    let sentUrl = "";
    let sentBody = "";
    const fetchImpl: FetchLike = async (url, init) => {
      sentUrl = url;
      sentBody = String(init?.body ?? "");
      return jsonResponse(
        {
          accessToken: "ulixdesk_a_access",
          refreshToken: "ulixdesk_r_refresh",
          accessExpiresAt: "2026-10-14T05:15:00.000Z",
          refreshExpiresAt: "2026-11-13T05:00:00.000Z",
          user: { name: "Local Owner", email: "owner@ulix.local" },
        },
        201,
      );
    };
    const result = await requestExtensionSignIn(
      { serverUrl: "http://127.0.0.1:3000", email: "owner@ulix.local", password },
      fetchImpl,
    );
    expect(sentUrl).toBe("http://127.0.0.1:3000/api/extension/session");
    expect(sentUrl).not.toContain(password);
    expect(sentBody).toContain(password);
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain(password);
  });

  it("reads the public release without sending an access token", async () => {
    const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
    const body = { latestVersion: "0.2.0", releasedAt: "2026-10-22T08:13:00.000Z" };
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, init });
      return jsonResponse(body);
    };
    expect(await fetchExtensionVersion("http://127.0.0.1:3000/", fetchImpl)).toEqual({ body });
    expect(calls[0]?.url).toBe("http://127.0.0.1:3000/api/extension/version");
    const headers = new Headers(calls[0]?.init?.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(calls[0]?.init?.credentials).toBe("omit");

    const unbuilt: FetchLike = async () => jsonResponse({ available: false, ...body }, 404);
    expect(await fetchExtensionVersion("http://127.0.0.1:3000", unbuilt)).toEqual({
      body: { available: false, ...body },
    });
    const failing: FetchLike = async () => jsonResponse({ error: "boom" }, 503);
    expect(await fetchExtensionVersion("http://127.0.0.1:3000", failing)).toBeNull();
    const down: FetchLike = async () => {
      throw new Error("offline");
    };
    expect(await fetchExtensionVersion("http://127.0.0.1:3000", down)).toBeNull();
  });

  it("sends the installed version on every request", async () => {
    vi.stubGlobal("chrome", { runtime: { getManifest: () => ({ version: "0.2.0.31" }) } });
    const sent: Array<{ url: string; version: string | null }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      sent.push({ url, version: new Headers(init?.headers).get("x-ulixdesk-extension-version") });
      return jsonResponse({ projects: [], timer: null });
    };
    await fetchProjects(config, fetchImpl);
    await fetchTimer(config, fetchImpl);
    await startTimer(config, "website", "", fetchImpl);
    await stopTimer(config, fetchImpl);
    await heartbeatTimer(config, fetchImpl);
    await fetchExtensionVersion(config.serverUrl, fetchImpl);
    await requestExtensionSignIn({ serverUrl: config.serverUrl, email: "a@ulix.test", password: "x" }, fetchImpl);
    expect(sent).toHaveLength(7);
    for (const request of sent) expect(request.version, request.url).toBe("0.2.0.31");
    vi.unstubAllGlobals();
  });

  it("reports a 426 from start as update-required with the published release", async () => {
    const body = {
      error: "Update required.",
      code: "EXTENSION_UPDATE_REQUIRED",
      latestVersion: "0.3.0",
      releasedAt: "2027-01-01T00:00:00.000Z",
    };
    const result = await startTimer(config, "website", "", async () => jsonResponse(body, 426));
    expect(result).toEqual({ ok: false, reason: "update-required", message: "Update required.", release: body });
  });

  it("loads open to-dos and sends a selected to-do when the timer starts", async () => {
    const calls: Array<{ url: string; body: string }> = [];
    const fetchImpl: FetchLike = async (url, init) => {
      calls.push({ url, body: String(init?.body ?? "") });
      if (url.endsWith("/api/todos") && init?.method === "POST") {
        return jsonResponse({ todo: { id: "todo-1", projectId: "website", title: "Design the header" } }, 201);
      }
      if (url.includes("/api/todos")) {
        return jsonResponse({ todos: [{ id: "todo-1", projectId: "website", title: "Design the header" }] });
      }
      return jsonResponse({ timer, warnings: [] }, 201);
    };
    expect(await fetchTodos(config, "website", fetchImpl)).toEqual({
      ok: true,
      todos: [{ id: "todo-1", projectId: "website", title: "Design the header" }],
    });
    expect(await createTodo(config, "website", "Design the header", fetchImpl)).toMatchObject({
      ok: true,
      todo: { id: "todo-1", title: "Design the header" },
    });
    expect(await startTimer(config, "website", "Note", fetchImpl, "todo-1")).toMatchObject({ ok: true });
    expect(calls.map((call) => call.url)).toEqual([
      "http://127.0.0.1:3000/api/todos?projectId=website",
      "http://127.0.0.1:3000/api/todos",
      "http://127.0.0.1:3000/api/timer/start",
    ]);
    expect(JSON.parse(calls[2]?.body ?? "{}")).toEqual({
      projectId: "website",
      note: "Note",
      todoId: "todo-1",
    });
    expect(calls[1]?.body).toContain("Design the header");
  });
});
