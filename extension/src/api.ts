import { popupCopy } from "./copy";
import { versionHeaders } from "./installed-version";
import { UPDATE_REQUIRED_CODE } from "./release-version";
import { isConfigured, normalizeServerUrl } from "./server-url";

export type ApiProject = {
  id: string;
  name: string;
  billable: boolean;
  client: { id: string; name: string } | null;
};

export type ApiTimer = {
  id: string;
  projectId: string;
  projectName: string;
  clientName: string | null;
  startedAt: string;
  billable: boolean;
  note: string | null;
  source: string;
  todoId?: string | null;
  todoTitle?: string | null;
};

export type ApiTodo = {
  id: string;
  projectId: string;
  title: string;
};

export type ConnectionConfig = {
  serverUrl: string;
  token: string;
};

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export type ClientFailure =
  | { ok: false; reason: "not-configured" }
  | { ok: false; reason: "invalid-url" }
  | { ok: false; reason: "unreachable"; message?: string }
  | { ok: false; reason: "unauthorized"; message: string }
  | { ok: false; reason: "invalid-response"; message: string }
  | { ok: false; reason: "http"; status: number; message: string };

export type ProjectsResult = { ok: true; projects: ApiProject[] } | ClientFailure;
export type TodosResult = { ok: true; todos: ApiTodo[] } | ClientFailure;
export type CreateTodoResult = { ok: true; todo: ApiTodo } | ClientFailure;
export type TimerResult = { ok: true; timer: ApiTimer | null } | ClientFailure;
export type StartResult =
  | { ok: true; timer: ApiTimer; warnings: string[] }
  | { ok: false; reason: "already-running"; timer: ApiTimer; message: string }
  | { ok: false; reason: "archived"; message: string }
  | { ok: false; reason: "missing"; message: string }
  | { ok: false; reason: "budget"; message: string }
  | { ok: false; reason: "update-required"; message: string; release: unknown }
  | ClientFailure;
export type StoppedEntry = {
  id: string;
  projectName: string;
  durationMs: number;
  note: string | null;
};
export type StopResult =
  | { ok: true; warnings: string[]; entry?: StoppedEntry }
  | { ok: false; reason: "too-short"; message: string }
  | { ok: false; reason: "not-running"; message: string }
  | ClientFailure;

type HttpFailure = {
  ok: false;
  reason: "http";
  status: number;
  message: string;
  body: unknown;
};

type RequestJson =
  | { ok: true; status: number; body: unknown }
  | Exclude<ClientFailure, { reason: "http" }>
  | HttpFailure;

function errorCode(body: unknown) {
  if (body && typeof body === "object" && "code" in body && typeof body.code === "string") {
    const code = body.code.trim();
    if (code) return code;
  }
  return null;
}

function errorMessage(body: unknown) {
  if (body && typeof body === "object" && "error" in body && typeof body.error === "string") {
    const message = body.error.trim();
    if (message) return message;
  }
  return "The server returned an error.";
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

async function requestJson(
  config: ConnectionConfig,
  path: string,
  init: { method: "GET" | "POST"; body?: string },
  fetchImpl: FetchLike,
): Promise<RequestJson> {
  if (!isConfigured(config)) return { ok: false, reason: "not-configured" };
  const base = normalizeServerUrl(config.serverUrl);
  if (!base.ok) return { ok: false, reason: "invalid-url" };

  const headers = new Headers(versionHeaders());
  headers.set("Accept", "application/json");
  headers.set("Authorization", `Bearer ${config.token}`);
  if (init.body !== undefined) headers.set("Content-Type", "application/json");

  let response: Response;
  try {
    response = await fetchImpl(`${base.origin}${path}`, {
      method: init.method,
      headers,
      body: init.body,
      cache: "no-store",
      credentials: "omit",
    });
  } catch {
    return { ok: false, reason: "unreachable" };
  }

  const body = await readBody(response);
  if (response.status === 401) {
    return { ok: false, reason: "unauthorized", message: errorMessage(body) };
  }
  if (body === undefined) {
    return {
      ok: false,
      reason: "invalid-response",
      message: "The server returned an unexpected response.",
    };
  }
  if (!response.ok) {
    return { ok: false, reason: "http", status: response.status, message: errorMessage(body), body };
  }
  return { ok: true, status: response.status, body };
}

function isProject(value: unknown): value is ApiProject {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  if (typeof record.id !== "string" || typeof record.name !== "string") return false;
  if (typeof record.billable !== "boolean") return false;
  if (record.client === null) return true;
  if (!record.client || typeof record.client !== "object") return false;
  const client = record.client as Record<string, unknown>;
  return typeof client.id === "string" && typeof client.name === "string";
}

function isTimer(value: unknown): value is ApiTimer {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.projectId === "string" &&
    typeof record.projectName === "string" &&
    (record.clientName === null || typeof record.clientName === "string") &&
    typeof record.startedAt === "string" &&
    typeof record.billable === "boolean" &&
    (record.note === null || typeof record.note === "string") &&
    typeof record.source === "string"
  );
}

function clientFailure(result: Exclude<RequestJson, { ok: true }>): ClientFailure {
  if (result.reason === "http") {
    return { ok: false, reason: "http", status: result.status, message: result.message };
  }
  return result;
}

export async function fetchProjects(
  config: ConnectionConfig,
  fetchImpl: FetchLike = fetch,
): Promise<ProjectsResult> {
  const result = await requestJson(config, "/api/projects", { method: "GET" }, fetchImpl);
  if (!result.ok) return clientFailure(result);
  if (!result.body || typeof result.body !== "object" || !("projects" in result.body)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  const projects = (result.body as { projects: unknown }).projects;
  if (!Array.isArray(projects) || !projects.every(isProject)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  return { ok: true, projects };
}

export async function fetchTimer(
  config: ConnectionConfig,
  fetchImpl: FetchLike = fetch,
): Promise<TimerResult> {
  const result = await requestJson(config, "/api/timer", { method: "GET" }, fetchImpl);
  if (!result.ok) return clientFailure(result);
  if (!result.body || typeof result.body !== "object" || !("timer" in result.body)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  const timer = (result.body as { timer: unknown }).timer;
  if (timer === null) return { ok: true, timer: null };
  if (!isTimer(timer)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  return { ok: true, timer };
}

function isTodo(value: unknown): value is ApiTodo {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.projectId === "string" &&
    typeof record.title === "string"
  );
}

export async function fetchTodos(
  config: ConnectionConfig,
  projectId: string,
  fetchImpl: FetchLike = fetch,
): Promise<TodosResult> {
  const result = await requestJson(
    config,
    `/api/todos?projectId=${encodeURIComponent(projectId)}`,
    { method: "GET" },
    fetchImpl,
  );
  if (!result.ok) return clientFailure(result);
  if (!result.body || typeof result.body !== "object" || !("todos" in result.body)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  const todos = (result.body as { todos: unknown }).todos;
  if (!Array.isArray(todos) || !todos.every(isTodo)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  return { ok: true, todos };
}

export async function createTodo(
  config: ConnectionConfig,
  projectId: string,
  title: string,
  fetchImpl: FetchLike = fetch,
): Promise<CreateTodoResult> {
  const result = await requestJson(
    config,
    "/api/todos",
    { method: "POST", body: JSON.stringify({ projectId, title }) },
    fetchImpl,
  );
  if (!result.ok) return clientFailure(result);
  if (!result.body || typeof result.body !== "object" || !isTodo((result.body as { todo?: unknown }).todo)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  return { ok: true, todo: (result.body as { todo: ApiTodo }).todo };
}

export async function startTimer(
  config: ConnectionConfig,
  projectId: string,
  note: string,
  fetchImpl: FetchLike = fetch,
  todoId = "",
): Promise<StartResult> {
  const result = await requestJson(
    config,
    "/api/timer/start",
    {
      method: "POST",
      body: JSON.stringify({ projectId, note, ...(todoId ? { todoId } : {}) }),
    },
    fetchImpl,
  );
  if (!result.ok && result.reason === "http" && errorCode(result.body) === "ALREADY_RUNNING") {
    const timer = result.body && typeof result.body === "object" ? (result.body as { timer?: unknown }).timer : null;
    if (isTimer(timer)) {
      return { ok: false, reason: "already-running", timer, message: result.message };
    }
  }
  if (!result.ok && result.reason === "http" && errorCode(result.body) === "PROJECT_ARCHIVED") {
    return { ok: false, reason: "archived", message: result.message };
  }
  if (!result.ok && result.reason === "http" && errorCode(result.body) === "PROJECT_NOT_FOUND") {
    return { ok: false, reason: "missing", message: popupCopy.projectMissing };
  }
  if (!result.ok && result.reason === "http" && errorCode(result.body) === "BUDGET_REACHED") {
    return { ok: false, reason: "budget", message: result.message };
  }
  if (!result.ok && result.reason === "http" && errorCode(result.body) === UPDATE_REQUIRED_CODE) {
    return { ok: false, reason: "update-required", message: result.message, release: result.body };
  }
  if (!result.ok) return clientFailure(result);
  if (!result.body || typeof result.body !== "object" || !isTimer((result.body as { timer?: unknown }).timer)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  const warnings = Array.isArray((result.body as { warnings?: unknown }).warnings)
    ? (result.body as { warnings: unknown[] }).warnings.filter((item): item is string => typeof item === "string")
    : [];
  return { ok: true, timer: (result.body as { timer: ApiTimer }).timer, warnings };
}

export type HeartbeatResult = { ok: true; running: boolean } | ClientFailure;

export async function heartbeatTimer(
  config: ConnectionConfig,
  fetchImpl: FetchLike = fetch,
): Promise<HeartbeatResult> {
  const result = await requestJson(
    config,
    "/api/timer/heartbeat",
    { method: "POST", body: "{}" },
    fetchImpl,
  );
  if (!result.ok) return clientFailure(result);
  if (!result.body || typeof result.body !== "object" || !("timer" in result.body)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  const timer = (result.body as { timer: unknown }).timer;
  if (timer === null) return { ok: true, running: false };
  if (!isTimer(timer)) {
    return { ok: false, reason: "invalid-response", message: "The server returned an unexpected response." };
  }
  return { ok: true, running: true };
}

function isStoppedEntry(value: unknown): value is StoppedEntry {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    typeof record.projectName === "string" &&
    typeof record.durationMs === "number" &&
    (record.note === null || typeof record.note === "string")
  );
}

/** With `entryId`, only that timer is stopped and repeating the call returns the same entry. */
export async function stopTimer(
  config: ConnectionConfig,
  fetchImpl: FetchLike = fetch,
  entryId = "",
): Promise<StopResult> {
  const result = await requestJson(
    config,
    "/api/timer/stop",
    { method: "POST", body: JSON.stringify(entryId ? { entryId } : {}) },
    fetchImpl,
  );
  if (!result.ok && result.reason === "http" && errorCode(result.body) === "TOO_SHORT") {
    return { ok: false, reason: "too-short", message: result.message };
  }
  if (!result.ok && result.reason === "http" && errorCode(result.body) === "NOT_RUNNING") {
    return { ok: false, reason: "not-running", message: result.message };
  }
  if (!result.ok) return clientFailure(result);
  const body = (result.body ?? {}) as { warnings?: unknown; entry?: unknown };
  const warnings = Array.isArray(body.warnings)
    ? body.warnings.filter((item): item is string => typeof item === "string")
    : [];
  return { ok: true, warnings, ...(isStoppedEntry(body.entry) ? { entry: body.entry } : {}) };
}

export async function saveTimerNote(
  config: ConnectionConfig,
  input: { entryId: string; note: string; baseNote: string },
  fetchImpl: FetchLike = fetch,
): Promise<{ ok: true; entry: StoppedEntry } | ClientFailure> {
  const result = await requestJson(
    config,
    "/api/timer/note",
    { method: "POST", body: JSON.stringify(input) },
    fetchImpl,
  );
  if (!result.ok) return clientFailure(result);
  const entry = (result.body as { entry?: unknown } | null)?.entry;
  if (!isStoppedEntry(entry)) {
    return { ok: false, reason: "invalid-response", message: popupCopy.unexpectedBody };
  }
  return { ok: true, entry };
}

export function testConnection(config: ConnectionConfig, fetchImpl: FetchLike = fetch) {
  return fetchProjects(config, fetchImpl);
}

export type SessionUser = { name: string; email: string };

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
  user: SessionUser;
};

export type SessionCallResult =
  | { ok: true; session: SessionTokens }
  | { ok: false; reason: "invalid-url" | "unreachable" | "invalid-response"; message: string; code: null }
  | { ok: false; reason: "rejected"; message: string; code: string | null };

export type RevokeResult =
  | { ok: true }
  | { ok: false; reason: "invalid-url" | "unreachable" | "invalid-response"; message: string; code: null }
  | { ok: false; reason: "rejected"; message: string; code: string | null };

function isSessionUser(value: unknown): value is SessionUser {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.name === "string" && typeof record.email === "string";
}

function isSessionTokens(value: unknown): value is SessionTokens {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.accessToken === "string" &&
    typeof record.refreshToken === "string" &&
    typeof record.accessExpiresAt === "string" &&
    typeof record.refreshExpiresAt === "string" &&
    isSessionUser(record.user)
  );
}

type PostJsonResult =
  | { ok: true; status: number; body: unknown }
  | { ok: false; reason: "invalid-url" | "unreachable" | "invalid-response"; message: string; code: null; status: number }
  | { ok: false; reason: "rejected"; message: string; code: string | null; status: number };

function sessionFailure(result: Extract<PostJsonResult, { ok: false }>): Extract<SessionCallResult, { ok: false }> {
  if (result.reason === "rejected") {
    return { ok: false, reason: "rejected", message: result.message, code: result.code };
  }
  return { ok: false, reason: result.reason, message: result.message, code: null };
}

async function postJson(
  serverUrl: string,
  path: string,
  body: unknown,
  fetchImpl: FetchLike,
): Promise<PostJsonResult> {
  const base = normalizeServerUrl(serverUrl);
  if (!base.ok) {
    return { ok: false, reason: "invalid-url", message: popupCopy.invalidUrlBody, code: null, status: 0 };
  }
  let response: Response;
  try {
    response = await fetchImpl(`${base.origin}${path}`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", ...versionHeaders() },
      body: JSON.stringify(body),
      cache: "no-store",
      credentials: "omit",
    });
  } catch {
    return { ok: false, reason: "unreachable", message: popupCopy.unreachableBody, code: null, status: 0 };
  }
  const payload = await readBody(response);
  if (payload === undefined) {
    return {
      ok: false,
      reason: "invalid-response",
      message: popupCopy.unexpectedBody,
      code: null,
      status: response.status,
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      reason: "rejected",
      message: errorMessage(payload),
      code: errorCode(payload),
      status: response.status,
    };
  }
  return { ok: true, status: response.status, body: payload };
}

export async function requestExtensionSignIn(
  input: { serverUrl: string; email: string; password: string },
  fetchImpl: FetchLike = fetch,
): Promise<SessionCallResult> {
  const result = await postJson(
    input.serverUrl,
    "/api/extension/session",
    { email: input.email, password: input.password },
    fetchImpl,
  );
  if (!result.ok) return sessionFailure(result);
  if (!isSessionTokens(result.body)) {
    return { ok: false, reason: "invalid-response", message: popupCopy.unexpectedBody, code: null };
  }
  return { ok: true, session: result.body };
}

export async function refreshSession(
  input: { serverUrl: string; refreshToken: string },
  fetchImpl: FetchLike = fetch,
): Promise<SessionCallResult> {
  const result = await postJson(
    input.serverUrl,
    "/api/extension/session/refresh",
    { refreshToken: input.refreshToken },
    fetchImpl,
  );
  if (!result.ok) return sessionFailure(result);
  if (!isSessionTokens(result.body)) {
    return { ok: false, reason: "invalid-response", message: popupCopy.unexpectedBody, code: null };
  }
  return { ok: true, session: result.body };
}

export async function revokeSession(
  input: { serverUrl: string; refreshToken: string },
  fetchImpl: FetchLike = fetch,
): Promise<RevokeResult> {
  const result = await postJson(
    input.serverUrl,
    "/api/extension/session/revoke",
    { refreshToken: input.refreshToken },
    fetchImpl,
  );
  if (!result.ok) return sessionFailure(result);
  return { ok: true };
}

/**
 * Public release check. No access token is sent. Null means the server could
 * not be asked. A 404 still carries the release when no zip is built.
 */
export async function fetchExtensionVersion(
  serverUrl: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ body: unknown } | null> {
  const base = normalizeServerUrl(serverUrl);
  if (!base.ok) return null;
  let response: Response;
  try {
    response = await fetchImpl(`${base.origin}/api/extension/version`, {
      method: "GET",
      headers: { Accept: "application/json", ...versionHeaders() },
      cache: "no-store",
      credentials: "omit",
    });
  } catch {
    return null;
  }
  if (!response.ok && response.status !== 404) return null;
  const body = await readBody(response);
  return body === undefined ? null : { body };
}

export async function fetchSession(
  config: ConnectionConfig,
  fetchImpl: FetchLike = fetch,
): Promise<{ ok: true; user: SessionUser } | ClientFailure> {
  const result = await requestJson(config, "/api/extension/session", { method: "GET" }, fetchImpl);
  if (!result.ok) return clientFailure(result);
  if (!result.body || typeof result.body !== "object" || !isSessionUser((result.body as { user?: unknown }).user)) {
    return { ok: false, reason: "invalid-response", message: popupCopy.unexpectedBody };
  }
  return { ok: true, user: (result.body as { user: SessionUser }).user };
}
