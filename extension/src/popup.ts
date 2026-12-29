import {
  createTodo,
  fetchProjects,
  fetchSession,
  fetchTimer,
  fetchTodos,
  requestExtensionSignIn,
  saveTimerNote,
  startTimer,
  stopTimer,
  type ApiProject,
  type ApiTimer,
  type ApiTodo,
  type ClientFailure,
} from "./api";
import { popupCopy } from "./copy";
import {
  draftOwner,
  readNoteDraft,
  readStoppedDrafts,
  writeNoteDraft,
  writeStoppedDrafts,
  type StoppedDraft,
} from "./drafts";
import { signOutOfExtension, type EnsureResult } from "./credentials";
import { hostAccessRequest } from "./host-permission";
import { installedVersion, showInstalledVersion } from "./installed-version";
import {
  derivePopup,
  failureAfterRefresh,
  popupChrome,
  projectClientParts,
  projectOptionLabel,
  type PopupModel,
} from "./popup-state";
import { describeSignIn, presentSignInError, serverUrlForSignIn } from "./sign-in-state";
import { applyServerSelection, loadBakedServerUrl } from "./default-server";
import { readSettings, writeSettings } from "./storage";
import { hostPermissionPattern, normalizeServerUrl } from "./server-url";
import { updateAvailableMessage, updateRequiredMessage } from "./release-version";
import { formatElapsed } from "./time";
import {
  cacheRelease,
  evaluateUpdate,
  parseRelease,
  readCachedRelease,
  refreshRelease,
  type CachedRelease,
  type UpdateState,
} from "./update-status";

const app = document.querySelector("#app");
if (!app) throw new Error("Missing popup root");
const root = app;

let projects: ApiProject[] | null = null;
let timer: ApiTimer | null = null;
let failure: ClientFailure | null = null;
let projectId = "";
let note = "";
let todos: ApiTodo[] = [];
let todosForProject = "";
let todosLoading = "";
let todoId = "";
let todoQuery = "";
let todoError: string | null = null;
let projectNotice: string | null = null;
let startedHere = false;
let alertMessage: string | null = null;
let loading = true;
let busy = false;
let permission = false;
let serverUrl = "";
let bakedServerUrl = "";
let token = "";
let tick = 0;
let signedIn = false;
let authResolved = false;
let accountName = "";
let accountEmail = "";
let email = "";
let password = "";
let formError: string | null = null;
let release: CachedRelease | null = null;
let releaseGeneration = 0;
/** Elapsed time frozen at the click while Stop is in flight. */
let stoppingMs: number | null = null;
let stoppedDrafts: StoppedDraft[] = [];
let savingEntryId = "";
let noteError: { entryId: string; message: string } | null = null;
let savedNotice: string | null = null;

function owner() {
  return draftOwner(serverUrl, accountEmail);
}

function requestBadgeRefresh() {
  void chrome.runtime.sendMessage({ type: "refresh-badge" });
}

function requestHeartbeat() {
  void chrome.runtime.sendMessage({ type: "heartbeat-now" });
}

function requestHeartbeatIdle() {
  void chrome.runtime.sendMessage({ type: "heartbeat-idle" });
}

function requestEnsureAccess(force = false): Promise<EnsureResult> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type: "ensure-access", force }, (result) => {
      const failed = chrome.runtime.lastError;
      if (failed || !result || typeof result !== "object" || !("ok" in result)) {
        resolve({ ok: false, signedOut: false, message: popupCopy.unreachableBody });
        return;
      }
      resolve(result as EnsureResult);
    });
  });
}

function updateState() {
  return evaluateUpdate(release, installedVersion(), serverUrl);
}

function updateRequired() {
  return updateState()?.status === "update_required";
}

/** Changes when the banner or lockout would look different. */
function updateFingerprint() {
  const state = updateState();
  if (!state) return "";
  const window = state.status === "update_available" ? updateAvailableMessage(state.latestVersion, state.remainingMs) : "";
  return [state.status, state.latestVersion, state.downloadUrl, window].join("|");
}

/** Shows the cached release at once, then asks the server. */
async function checkRelease() {
  const generation = ++releaseGeneration;
  const server = serverUrl;
  const cached = await readCachedRelease();
  if (generation !== releaseGeneration) return;
  applyRelease(cached);
  const fresh = await refreshRelease(server);
  if (generation !== releaseGeneration) return;
  applyRelease(fresh);
}

function applyRelease(next: CachedRelease | null) {
  const before = updateFingerprint();
  release = next;
  if (updateFingerprint() !== before) render();
}

async function load() {
  loading = true;
  authResolved = false;
  startedHere = false;
  projectNotice = null;
  render();
  const settings = await readSettings();
  const baked = await loadBakedServerUrl();
  bakedServerUrl = baked;
  const hasSession = Boolean(settings.token || settings.refreshToken);
  // An existing session keeps its saved server, including one set on the options
  // page. Sign-in ignores that saved value and uses the baked server.
  serverUrl = hasSession
    ? applyServerSelection(settings.serverUrl, baked).serverUrl
    : serverUrlForSignIn(settings.serverUrl, baked);
  void checkRelease();
  projectId = settings.lastProjectId;
  accountName = settings.userName;
  accountEmail = settings.userEmail;
  stoppedDrafts = await readStoppedDrafts(owner());
  note = await readNoteDraft(owner());

  if (!settings.token && !settings.refreshToken) {
    signedIn = false;
    authResolved = true;
    token = "";
    projects = null;
    timer = null;
    failure = null;
    loading = false;
    render();
    requestBadgeRefresh();
    return;
  }

  signedIn = true;
  authResolved = true;
  render();

  const parsed = normalizeServerUrl(serverUrl);
  const [ready, allowed] = await Promise.all([
    requestEnsureAccess(),
    parsed.ok
      ? chrome.permissions.contains({ origins: [hostPermissionPattern(parsed.origin)] })
      : Promise.resolve(false),
  ]);
  // Refresh the flag even when ensureAccess fails. A stale false hides the real error
  // behind "Permission needed" after Chrome has already granted access.
  permission = Boolean(parsed.ok && allowed);

  if (!ready.ok) {
    if (ready.signedOut) {
      signedIn = false;
      token = "";
      signInAgainstBakedServer();
      formError = ready.message ? presentSignInError(ready.message) : null;
      failure = null;
      loading = false;
      render();
      requestBadgeRefresh();
      return;
    }
    signedIn = true;
    token = settings.token;
    failure = failureAfterRefresh(ready.message);
    projects = null;
    timer = null;
    loading = false;
    render();
    requestBadgeRefresh();
    return;
  }

  signedIn = true;
  token = ready.settings.token;
  const previousServer = serverUrl;
  serverUrl = ready.settings.serverUrl || serverUrl;
  if (serverUrl !== previousServer) void checkRelease();
  accountName = ready.settings.userName;
  accountEmail = ready.settings.userEmail;

  if (!permission || !parsed.ok) {
    projects = null;
    timer = null;
    failure = null;
    loading = false;
    render();
    requestBadgeRefresh();
    return;
  }

  let projectResult = await fetchProjects(ready.settings);
  let timerResult = await fetchTimer(ready.settings);
  if (
    ready.settings.refreshToken &&
    ((!projectResult.ok && projectResult.reason === "unauthorized") ||
      (!timerResult.ok && timerResult.reason === "unauthorized"))
  ) {
    const again = await requestEnsureAccess(true);
    if (!again.ok) {
      signedIn = !again.signedOut;
      if (again.signedOut) {
        signedIn = false;
        token = "";
        signInAgainstBakedServer();
        formError = again.message ? presentSignInError(again.message) : null;
      } else {
        failure = failureAfterRefresh(again.message);
      }
      projects = null;
      timer = null;
      loading = false;
      render();
      requestBadgeRefresh();
      return;
    }
    token = again.settings.token;
    accountName = again.settings.userName;
    accountEmail = again.settings.userEmail;
    projectResult = await fetchProjects(again.settings);
    timerResult = await fetchTimer(again.settings);
  }

  const who = await fetchSession({ serverUrl, token });
  if (who.ok) {
    accountName = who.user.name;
    accountEmail = who.user.email;
    await writeSettings({ userName: accountName, userEmail: accountEmail });
  }

  failure = !projectResult.ok ? projectResult : !timerResult.ok ? timerResult : null;
  projects = projectResult.ok ? projectResult.projects : null;
  timer = timerResult.ok ? timerResult.timer : null;
  if (
    settings.lastProjectId &&
    projects &&
    !projects.some((project) => project.id === settings.lastProjectId)
  ) {
    projectNotice = projects.length > 0 ? popupCopy.projectGone : null;
    projectId = "";
    await writeSettings({ lastProjectId: "" });
  }
  loading = false;
  render();
  requestBadgeRefresh();
}

function render() {
  const focused = document.activeElement;
  const restoreId =
    (focused instanceof HTMLInputElement && focused.id === "todo-search") ||
    (focused instanceof HTMLTextAreaElement && focused.id)
      ? focused.id
      : "";
  root.replaceChildren(view());
  if (restoreId) {
    const field = document.getElementById(restoreId);
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      field.focus();
      const end = field.value.length;
      field.setSelectionRange(end, end);
    }
  }
  if (signedIn) {
    const model = currentModel();
    if (model.kind === "running" && stoppingMs === null) scheduleTick(model.startedAt);
    else window.clearInterval(tick);
  } else {
    window.clearInterval(tick);
  }
}

function currentModel(): PopupModel {
  return derivePopup({
    serverUrl,
    token,
    permission,
    projects,
    timer,
    failure,
    projectId,
    note,
    now: Date.now(),
    projectNotice,
    startedHere,
    alert: alertMessage,
    loading,
  });
}

function scheduleTick(startedAt: string) {
  window.clearInterval(tick);
  tick = window.setInterval(() => {
    const elapsed = root.querySelector("[data-elapsed]");
    if (!elapsed) return;
    elapsed.textContent = formatElapsed(Date.now() - Date.parse(startedAt));
  }, 1000);
}

function view() {
  const shell = el("div", "shell");
  shell.append(header());
  const chrome = popupChrome({ authResolved, signedIn });
  if (chrome === "pending") {
    shell.append(el("p", "state-body", popupCopy.opening), versionFooter());
    return shell;
  }
  const update = updateState();
  if (chrome === "sign-in") {
    if (update) shell.append(updateCallout(update));
    shell.append(signInForm(), versionFooter());
    return shell;
  }
  shell.append(accountStrip());
  if (update) shell.append(updateCallout(update));
  const model = currentModel();
  // A stopped timer waits for Save and exit before the Start form comes back.
  const holdStart = stoppedDrafts.length > 0 && (model.kind === "idle" || model.kind === "no-projects");
  if (!holdStart) shell.append(update?.status === "update_required" ? lockedBody(model) : bodyFor(model));
  else if (alertMessage) shell.append(noteLine(alertMessage, "alert"));
  if (savedNotice) shell.append(noteLine(savedNotice, "helper"));
  for (const draft of stoppedDrafts) shell.append(stoppedPanel(draft));
  shell.append(versionFooter());
  return shell;
}

function updateCallout(update: UpdateState) {
  const required = update.status === "update_required";
  const box = el("div", required ? "update-card" : "update-banner");
  box.id = required ? "update-required" : "update-available";
  box.setAttribute("role", required ? "alert" : "status");
  const message = required
    ? updateRequiredMessage(update.installedVersion, update.latestVersion)
    : updateAvailableMessage(update.latestVersion, update.remainingMs);
  box.append(el("p", "update-message", message));

  const link = document.createElement("a");
  link.className = required ? "button primary" : "update-link";
  link.href = update.downloadUrl;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = required ? popupCopy.downloadLatest : popupCopy.downloadUpdate;
  box.append(link);
  if (required) box.append(el("p", "update-hint", popupCopy.reloadHint));
  return box;
}

/**
 * Past the grace window nothing can be started. A running timer still shows
 * with its Stop button, and a failed check keeps its retry, so no time is lost.
 */
function lockedBody(model: PopupModel) {
  if (model.kind === "idle" || model.kind === "no-projects") {
    const panel = el("div", "panel");
    if (alertMessage) panel.append(noteLine(alertMessage, "alert"));
    return panel;
  }
  const panel = bodyFor(model);
  if (model.kind === "running") panel.prepend(el("p", "state-body", popupCopy.runningTimerSafe));
  return panel;
}

function versionFooter() {
  const footer = el("p", "version-footer");
  footer.id = "version";
  showInstalledVersion(footer);
  return footer;
}

function header() {
  const row = el("div", "brand");
  const logo = document.createElement("img");
  logo.className = "logo";
  logo.src = "ulix-logo.svg";
  logo.alt = "Ulix";
  logo.width = 103;
  logo.height = 44;
  row.append(logo);
  return row;
}

function accountStrip() {
  const row = el("div", "account");
  const text = el("div", "brand-text");
  if (accountName || accountEmail) {
    text.append(el("span", "account-name", accountName || accountEmail));
    if (accountName && accountEmail) text.append(el("span", "hint", accountEmail));
  } else {
    text.append(el("span", "account-name", popupCopy.signedInWithToken));
  }
  row.append(text, button(popupCopy.signOut, "secondary", () => void onSignOut(), busy));
  return row;
}

function signInForm() {
  const form = document.createElement("form");
  form.className = "stack";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onSignInClick();
  });
  form.append(el("h2", "state-title", popupCopy.signInTitle));
  form.append(el("p", "state-body", popupCopy.signInIntro));

  const emailField = el("label", "field");
  emailField.append(el("span", "label", popupCopy.emailLabel));
  const emailInput = document.createElement("input");
  emailInput.id = "email";
  emailInput.name = "email";
  emailInput.type = "email";
  emailInput.autocomplete = "username";
  emailInput.required = true;
  emailInput.value = email;
  emailInput.addEventListener("input", () => {
    email = emailInput.value;
  });
  emailField.append(emailInput);

  const passwordField = el("label", "field");
  passwordField.append(el("span", "label", popupCopy.passwordLabel));
  const passwordInput = document.createElement("input");
  passwordInput.id = "password";
  passwordInput.name = "password";
  passwordInput.type = "password";
  passwordInput.autocomplete = "current-password";
  passwordInput.required = true;
  passwordInput.value = password;
  passwordInput.addEventListener("input", () => {
    password = passwordInput.value;
  });
  passwordField.append(passwordInput);

  form.append(emailField, passwordField);
  if (formError) form.append(noteLine(formError, "alert"));
  const submit = button(busy ? popupCopy.signingIn : popupCopy.signIn, "primary", () => undefined);
  submit.type = "submit";
  submit.disabled = busy;
  form.append(submit);
  return form;
}

function onSignInClick() {
  const described = describeSignIn({
    serverUrl,
    email,
    password,
  });
  if (!described.ok) {
    formError = presentSignInError(described.message);
    render();
    return;
  }
  const parsed = normalizeServerUrl(described.serverUrl);
  if (!parsed.ok) return;
  const pattern = hostPermissionPattern(parsed.origin);
  const passwordValue = password;
  chrome.permissions.request(hostAccessRequest(pattern), (granted) => {
    void chrome.runtime.lastError;
    if (!granted) {
      formError = presentSignInError(popupCopy.permissionBody);
      render();
      return;
    }
    void completeSignIn(described.serverUrl, described.email, passwordValue);
  });
}

async function completeSignIn(nextServer: string, nextEmail: string, passwordValue: string) {
  busy = true;
  formError = null;
  render();
  const result = await requestExtensionSignIn({
    serverUrl: nextServer,
    email: nextEmail,
    password: passwordValue,
  });
  busy = false;
  if (!result.ok) {
    formError = presentSignInError(result.message);
    render();
    return;
  }
  password = "";
  await writeSettings({
    serverUrl: nextServer,
    token: result.session.accessToken,
    refreshToken: result.session.refreshToken,
    accessExpiresAt: result.session.accessExpiresAt,
    userName: result.session.user.name,
    userEmail: result.session.user.email,
  });
  formError = null;
  await load();
}

async function onSignOut() {
  if (busy) return;
  busy = true;
  render();
  const result = await signOutOfExtension();
  busy = false;
  if (!result.ok) {
    formError = result.message;
    alertMessage = result.message;
    render();
    return;
  }
  signedIn = false;
  token = "";
  password = "";
  signInAgainstBakedServer();
  accountName = "";
  accountEmail = "";
  projects = null;
  timer = null;
  failure = null;
  formError = null;
  alertMessage = null;
  note = "";
  stoppedDrafts = [];
  noteError = null;
  savedNotice = null;
  render();
  requestBadgeRefresh();
}

function signInAgainstBakedServer() {
  const next = serverUrlForSignIn("", bakedServerUrl);
  if (next === serverUrl) return;
  serverUrl = next;
  void checkRelease();
}

function grantPermission() {
  const parsed = normalizeServerUrl(serverUrl);
  if (!parsed.ok) return;
  const pattern = hostPermissionPattern(parsed.origin);
  chrome.permissions.request(hostAccessRequest(pattern), (granted) => {
    void chrome.runtime.lastError;
    if (!granted) {
      alertMessage = popupCopy.permissionBody;
      render();
      return;
    }
    void load();
  });
}

function bodyFor(model: PopupModel) {
  const panel = el("div", "panel");
  switch (model.kind) {
    case "loading":
      panel.append(statusBlock(popupCopy.loading, ""));
      break;
    case "not-connected":
      panel.append(signInForm());
      break;
    case "permission":
      panel.append(
        statusBlock(popupCopy.permissionTitle, popupCopy.permissionBody),
        button(popupCopy.grant, "primary", () => grantPermission()),
      );
      break;
    case "invalid-url":
      panel.append(
        statusBlock(popupCopy.invalidUrlTitle, popupCopy.invalidUrlBody),
        optionsLink(),
      );
      break;
    case "unreachable":
      panel.append(
        statusBlock(popupCopy.unreachableTitle, popupCopy.unreachableBody),
        ...(model.message ? [noteLine(model.message, "alert")] : []),
        button(popupCopy.tryAgain, "primary", () => void load()),
      );
      break;
    case "unauthorized":
      panel.append(
        statusBlock(popupCopy.unauthorizedTitle, popupCopy.unauthorizedBody),
        button(popupCopy.signOut, "primary", () => void onSignOut()),
      );
      break;
    case "unexpected":
      panel.append(
        statusBlock(popupCopy.unexpectedTitle, popupCopy.unexpectedBody),
        button(popupCopy.tryAgain, "primary", () => void load()),
      );
      break;
    case "no-projects":
      panel.append(statusBlock(popupCopy.noProjectsTitle, popupCopy.noProjectsBody));
      break;
    case "idle":
      panel.append(idleForm(model));
      break;
    case "running":
      panel.append(runningView(model));
      break;
    default:
      break;
  }
  return panel;
}

function idleForm(model: Extract<PopupModel, { kind: "idle" }>) {
  const form = document.createElement("form");
  form.className = "stack";
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void onStart();
  });

  const projectField = el("label", "field");
  projectField.append(el("span", "label", popupCopy.projectLabel));
  const select = document.createElement("select");
  select.id = "project";
  select.name = "projectId";
  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = popupCopy.projectPlaceholder;
  select.append(placeholder);
  for (const project of model.projects) {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = projectOptionLabel(project);
    select.append(option);
  }
  select.value = model.projectId;
  select.addEventListener("change", () => {
    projectId = select.value;
    projectNotice = null;
    alertMessage = null;
    todoId = "";
    todoQuery = "";
    todoError = null;
    todos = [];
    todosForProject = "";
    void writeSettings({ lastProjectId: projectId });
    render();
  });
  projectField.append(select);

  const noteField = el("label", "field");
  const noteLabel = el("span", "label-row");
  noteLabel.append(el("span", "label", popupCopy.noteLabel));
  noteLabel.append(el("span", "optional", popupCopy.noteOptional));
  const textarea = document.createElement("textarea");
  textarea.id = "note";
  textarea.name = "note";
  textarea.rows = 2;
  textarea.maxLength = 2000;
  textarea.placeholder = popupCopy.notePlaceholder;
  textarea.value = model.note;
  textarea.addEventListener("input", () => {
    note = textarea.value;
    void writeNoteDraft(owner(), note);
  });
  noteField.append(noteLabel, textarea);

  form.append(projectField);
  const selectedName = model.projects.find((project) => project.id === model.projectId)?.name ?? "";
  const client = clientLine(selectedName, model.clientName);
  if (client) form.append(client);
  if (model.projectId) form.append(todoField(model.projectId));
  if (model.notice) form.append(noteLine(model.notice, "notice"));
  else form.append(noteLine(model.helper, "helper"));
  if (model.alert) form.append(noteLine(model.alert, "alert"));
  form.append(noteField);
  const start = button(busy ? popupCopy.starting : popupCopy.start, "primary", () => undefined);
  start.type = "submit";
  start.disabled = busy || !model.projectId;
  form.append(start);
  return form;
}

function stoppedPanel(draft: StoppedDraft) {
  const form = document.createElement("form");
  form.className = "stack stopped";
  form.setAttribute("aria-label", "Stopped timer");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void onSaveStopped(draft.entryId);
  });
  const title = el("p", "status-line", popupCopy.timerSaved);
  title.setAttribute("role", "status");
  const elapsed = el("p", "elapsed", formatElapsed(draft.durationMs));
  elapsed.prepend(el("span", "sr-only", `${popupCopy.savedTimeLabel} `));
  form.append(title, el("h2", "project-name", draft.projectName), elapsed);

  const field = el("label", "field");
  field.append(el("span", "label", popupCopy.stoppedNoteLabel));
  const textarea = document.createElement("textarea");
  textarea.id = `stopped-note-${draft.entryId}`;
  textarea.rows = 3;
  textarea.maxLength = 2000;
  textarea.placeholder = popupCopy.stoppedNotePlaceholder;
  textarea.value = draft.draft;
  textarea.readOnly = savingEntryId === draft.entryId;
  textarea.addEventListener("input", () => {
    draft.draft = textarea.value;
    void writeStoppedDrafts(owner(), stoppedDrafts);
  });
  field.append(textarea);
  form.append(field);

  const failed = noteError?.entryId === draft.entryId ? noteError.message : null;
  if (failed) form.append(noteLine(failed, "alert"));
  const save = button(
    savingEntryId === draft.entryId ? popupCopy.saving : popupCopy.saveAndExit,
    "primary",
    () => undefined,
    Boolean(savingEntryId),
  );
  save.type = "submit";
  form.append(save);
  if (failed) {
    form.append(button(popupCopy.discardNote, "secondary", () => void removeDraft(draft.entryId), Boolean(savingEntryId)));
  }
  return form;
}

async function removeDraft(entryId: string) {
  stoppedDrafts = stoppedDrafts.filter((draft) => draft.entryId !== entryId);
  await writeStoppedDrafts(owner(), stoppedDrafts);
  render();
}

/** Access tokens last 15 minutes, so an open popup may need one refresh and retry. */
async function withFreshAccess<T extends { ok: true } | { ok: false; reason: string }>(
  call: () => Promise<T>,
): Promise<T> {
  const first = await call();
  if (first.ok || first.reason !== "unauthorized") return first;
  const again = await requestEnsureAccess(true);
  if (!again.ok) return first;
  token = again.settings.token;
  return call();
}

async function onSaveStopped(entryId: string) {
  const draft = stoppedDrafts.find((item) => item.entryId === entryId);
  if (!draft || savingEntryId) return;
  savingEntryId = entryId;
  noteError = null;
  render();
  const result = await withFreshAccess(() =>
    saveTimerNote({ serverUrl, token }, { entryId, note: draft.draft, baseNote: draft.note }),
  );
  savingEntryId = "";
  if (!result.ok) {
    const message = result.reason === "http" ? result.message : popupCopy.noteSaveFailed;
    noteError = { entryId, message };
    render();
    return;
  }
  alertMessage = null;
  savedNotice = `${popupCopy.savedToTimesheet}: ${formatElapsed(draft.durationMs)} on ${draft.projectName}.`;
  await removeDraft(entryId);
}

function runningView(model: Extract<PopupModel, { kind: "running" }>) {
  const wrap = el("div", "stack");
  const status = el("p", "status-line", model.status);
  status.setAttribute("role", "status");
  const name = el("h2", "project-name", model.projectName);
  wrap.append(status, name);
  if (model.todoTitle) wrap.append(el("p", "client-name", model.todoTitle));
  const client = clientLine(model.projectName, model.clientName);
  if (client) wrap.append(client);
  if (timer?.note) wrap.append(el("p", "state-body", timer.note));
  const elapsed = el("p", "elapsed", stoppingMs === null ? model.elapsedLabel : formatElapsed(stoppingMs));
  elapsed.dataset.elapsed = "true";
  const elapsedLabel = el("span", "sr-only", `${popupCopy.elapsedLabel} `);
  elapsed.prepend(elapsedLabel);
  wrap.append(elapsed);
  if (model.alert) wrap.append(noteLine(model.alert, "alert"));
  if (stoppingMs !== null) wrap.append(noteLine(popupCopy.stoppingStatus, "notice"));
  wrap.append(button(busy ? popupCopy.stopping : popupCopy.stop, "danger", () => void onStop(), busy));
  return wrap;
}

function todoField(currentProjectId: string) {
  ensureTodos(currentProjectId);
  const field = el("div", "field");
  const label = el("span", "label-row");
  label.append(el("span", "label", popupCopy.todoLabel));
  label.append(el("span", "optional", popupCopy.todoOptional));
  const search = document.createElement("input");
  search.type = "text";
  search.id = "todo-search";
  search.placeholder = popupCopy.todoSearch;
  search.value = todoQuery;
  search.addEventListener("input", () => {
    todoQuery = search.value;
    render();
  });
  field.append(label, search);
  if (todosLoading === currentProjectId && todosForProject !== currentProjectId) {
    field.append(el("p", "todo-heading", popupCopy.todoLoading));
    return field;
  }
  if (todoError) field.append(noteLine(todoError, "alert"));
  const needle = todoQuery.trim().toLowerCase();
  const matches = todos.filter((todo) => !needle || todo.title.toLowerCase().includes(needle));
  const exact = todos.find((todo) => todo.title.toLowerCase() === needle);
  field.append(el("p", "todo-heading", popupCopy.todoMine));
  const list = document.createElement("ul");
  list.className = "todo-list";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", popupCopy.todoMine);
  const none = document.createElement("button");
  none.type = "button";
  none.className = "todo-option";
  none.textContent = popupCopy.todoNone;
  none.setAttribute("role", "option");
  none.setAttribute("aria-selected", todoId ? "false" : "true");
  none.addEventListener("click", () => {
    todoId = "";
    render();
  });
  const noneItem = document.createElement("li");
  noneItem.append(none);
  list.append(noneItem);
  for (const todo of matches) {
    const item = document.createElement("li");
    const option = document.createElement("button");
    option.type = "button";
    option.className = "todo-option";
    option.textContent = todo.title;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", todo.id === todoId ? "true" : "false");
    option.addEventListener("click", () => {
      todoId = todo.id;
      todoQuery = "";
      render();
    });
    item.append(option);
    list.append(item);
  }
  if (matches.length === 0) {
    const empty = document.createElement("li");
    empty.className = "todo-empty";
    empty.textContent = popupCopy.todoEmpty;
    list.append(empty);
  }
  if (needle && !exact) {
    const item = document.createElement("li");
    const add = document.createElement("button");
    add.type = "button";
    add.className = "todo-add";
    add.textContent = `${popupCopy.todoAdd} “${todoQuery.trim()}”`;
    add.addEventListener("click", () => {
      void addTodo(currentProjectId, todoQuery.trim());
    });
    item.append(add);
    list.append(item);
  }
  field.append(list);
  return field;
}

async function addTodo(currentProjectId: string, title: string) {
  if (busy || !title) return;
  busy = true;
  todoError = null;
  render();
  const created = await createTodo({ serverUrl, token }, currentProjectId, title);
  busy = false;
  if (!created.ok) {
    todoError = created.reason === "http" ? created.message : popupCopy.todoFailed;
    render();
    if (created.reason === "http" && created.status === 426) void checkRelease();
    return;
  }
  todos = [...todos.filter((todo) => todo.id !== created.todo.id), created.todo].sort((a, b) =>
    a.title.localeCompare(b.title, "en", { sensitivity: "base" }),
  );
  todoId = created.todo.id;
  todoQuery = "";
  render();
}

function ensureTodos(currentProjectId: string) {
  if (!currentProjectId || todosForProject === currentProjectId || todosLoading === currentProjectId) return;
  todosLoading = currentProjectId;
  void fetchTodos({ serverUrl, token }, currentProjectId).then((result) => {
    if (projectId !== currentProjectId) return;
    todosLoading = "";
    if (!result.ok) {
      todos = [];
      todosForProject = currentProjectId;
      todoError = result.reason === "http" ? result.message : popupCopy.todoFailed;
    } else {
      todos = result.todos;
      todosForProject = currentProjectId;
      todoError = null;
    }
    render();
  });
}

async function onStart() {
  if (busy || !projectId) return;
  if (updateRequired()) {
    render();
    return;
  }
  busy = true;
  alertMessage = null;
  savedNotice = null;
  render();
  let selectedTodo = todoId;
  const draft = todoQuery.trim();
  if (!selectedTodo && draft) {
    const exact = todos.find((todo) => todo.title.toLowerCase() === draft.toLowerCase());
    if (exact) selectedTodo = exact.id;
    else {
      const created = await createTodo({ serverUrl, token }, projectId, draft);
      if (!created.ok) {
        busy = false;
        todoError = created.reason === "http" ? created.message : popupCopy.todoFailed;
        render();
        if (created.reason === "http" && created.status === 426) void checkRelease();
        return;
      }
      selectedTodo = created.todo.id;
      todos = [...todos, created.todo];
      todoId = created.todo.id;
      todoQuery = "";
    }
  }
  const result = await startTimer({ serverUrl, token }, projectId, note.trim(), fetch, selectedTodo);
  busy = false;
  if (result.ok) {
    timer = result.timer;
    note = "";
    await writeNoteDraft(owner(), "");
    projectNotice = null;
    startedHere = true;
    alertMessage = result.warnings[0] ?? null;
    failure = null;
  } else if (result.reason === "already-running") {
    timer = result.timer;
    startedHere = false;
    alertMessage = null;
    failure = null;
  } else if (result.reason === "archived") {
    projectNotice = popupCopy.projectGone;
    projectId = "";
    alertMessage = null;
    await writeSettings({ lastProjectId: "" });
    const refreshed = await fetchProjects({ serverUrl, token });
    if (refreshed.ok) projects = refreshed.projects;
  } else if (result.reason === "missing") {
    projectNotice = popupCopy.projectMissing;
    projectId = "";
    alertMessage = null;
    await writeSettings({ lastProjectId: "" });
    const refreshed = await fetchProjects({ serverUrl, token });
    if (refreshed.ok) projects = refreshed.projects;
  } else if (result.reason === "budget") {
    alertMessage = result.message;
    failure = null;
  } else if (result.reason === "update-required") {
    const published = parseRelease(result.release, serverUrl);
    if (published) {
      release = published;
      await cacheRelease(published);
    }
    alertMessage = published ? null : result.message;
    failure = null;
  } else if (result.reason === "unauthorized" || result.reason === "unreachable" || result.reason === "invalid-response") {
    failure = result;
    projects = null;
    timer = null;
  } else if (result.reason === "http") {
    alertMessage = result.message;
  } else {
    failure = result;
  }
  render();
  requestBadgeRefresh();
  if (timer) requestHeartbeat();
}

async function onStop() {
  if (busy || !timer) return;
  const target = timer;
  busy = true;
  stoppingMs = Date.now() - Date.parse(target.startedAt);
  alertMessage = null;
  savedNotice = null;
  render();
  const result = await withFreshAccess(() => stopTimer({ serverUrl, token }, fetch, target.id));
  if (result.ok && result.entry) {
    const { entry } = result;
    if (!stoppedDrafts.some((draft) => draft.entryId === entry.id)) {
      stoppedDrafts = [
        ...stoppedDrafts,
        {
          owner: owner(),
          entryId: entry.id,
          projectName: entry.projectName,
          durationMs: entry.durationMs,
          note: entry.note ?? "",
          draft: entry.note ?? "",
        },
      ];
      await writeStoppedDrafts(owner(), stoppedDrafts);
    }
  }
  busy = false;
  stoppingMs = null;
  if (result.ok) {
    timer = null;
    alertMessage = result.warnings[0] ?? (result.entry ? null : popupCopy.timerSaved);
    failure = null;
  } else if (result.reason === "too-short") {
    alertMessage = result.message;
  } else if (result.reason === "not-running") {
    timer = null;
    alertMessage = result.message;
  } else if (result.reason === "unreachable" || result.reason === "invalid-response") {
    // The timer stays on screen. Nothing says the server stopped it.
    alertMessage = popupCopy.stopUnreachable;
  } else if (result.reason === "unauthorized") {
    failure = result;
    projects = null;
    timer = null;
  } else if (result.reason === "http") {
    alertMessage = result.message;
  } else {
    failure = result;
  }
  render();
  requestBadgeRefresh();
  if (result.ok || result.reason === "not-running") requestHeartbeatIdle();
}

function clientLine(projectName: string, clientName: string | null) {
  const parts = projectClientParts(projectName, clientName);
  if (!parts) return null;
  const line = document.createElement("p");
  line.className = "client-name";
  line.id = "project-client";
  line.append(document.createTextNode(parts.projectName ? `${parts.projectName} - ` : "- "));
  const name = document.createElement("strong");
  name.textContent = parts.clientName;
  line.append(name);
  return line;
}

function statusBlock(title: string, body: string) {
  const wrap = el("div", "stack");
  const heading = el("h2", "state-title", title);
  wrap.append(heading);
  if (body) {
    const paragraph = el("p", "state-body", body);
    paragraph.setAttribute("role", "status");
    wrap.append(paragraph);
  }
  return wrap;
}

function noteLine(text: string, tone: "notice" | "helper" | "alert") {
  const paragraph = el("p", tone, text);
  paragraph.setAttribute("role", tone === "alert" ? "alert" : "status");
  return paragraph;
}

function button(
  label: string,
  tone: "primary" | "danger" | "secondary",
  onClick: () => void,
  disabled = false,
) {
  const node = document.createElement("button");
  node.type = "button";
  node.className =
    tone === "danger" ? "button danger" : tone === "secondary" ? "button secondary" : "button primary";
  node.textContent = label;
  node.disabled = disabled;
  node.addEventListener("click", onClick);
  return node;
}

function optionsLink() {
  const link = document.createElement("a");
  link.className = "text-button";
  link.href = chrome.runtime.getURL("options.html");
  link.textContent = popupCopy.openOptions;
  link.addEventListener("click", (event) => {
    event.preventDefault();
    chrome.runtime.openOptionsPage();
  });
  return link;
}

function el(tag: "div" | "span" | "p" | "h2" | "label", className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

void load();
