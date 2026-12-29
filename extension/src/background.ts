import { fetchTimer, heartbeatTimer } from "./api";
import { decideBadge } from "./badge";
import { ensureAccess } from "./credentials";
import { popupCopy } from "./copy";
import { NOTE_DRAFT_KEY, STOPPED_TIMERS_KEY } from "./drafts";
import { loadBakedServerUrl } from "./default-server";
import { readSettings } from "./storage";
import { hostPermissionPattern, isConfigured, normalizeServerUrl } from "./server-url";
import { refreshRelease, UPDATE_STATUS_KEY } from "./update-status";

export const ALARM_NAME = "ulixdesk-timer-sync";
export const ALARM_PERIOD_MINUTES = 1;
/**
 * Chrome MV3 does not honor alarm periods under 30 seconds (Chrome 120+).
 * Half a minute is the shortest reliable heartbeat while a profile is open.
 */
export const HEARTBEAT_ALARM_NAME = "ulixdesk-timer-heartbeat";
export const HEARTBEAT_PERIOD_MINUTES = 0.5;
export const VERSION_ALARM_NAME = "ulixdesk-version-check";
export const VERSION_PERIOD_MINUTES = 30;
export const TIMER_LIVE_KEY = "ulixdeskTimerLive";
/** Bookkeeping that changes often, such as on every keystroke, and needs no badge sync. */
const QUIET_KEYS = new Set([TIMER_LIVE_KEY, UPDATE_STATUS_KEY, NOTE_DRAFT_KEY, STOPPED_TIMERS_KEY]);
const BADGE_COLOR = "#1151b4";

async function rememberTimer(running: boolean) {
  await chrome.storage.local.set({ [TIMER_LIVE_KEY]: running });
}

async function timerMarkedLive() {
  const stored = await chrome.storage.local.get(TIMER_LIVE_KEY);
  return stored[TIMER_LIVE_KEY] !== false;
}

async function connectionSettings() {
  const ready = await ensureAccess();
  const settings = ready.ok ? ready.settings : await readSettings();
  const parsed = normalizeServerUrl(settings.serverUrl);
  const configured = isConfigured(settings) && parsed.ok;
  const permission =
    configured && parsed.ok
      ? await chrome.permissions.contains({ origins: [hostPermissionPattern(parsed.origin)] })
      : false;
  return { settings, configured, permission };
}

async function sendHeartbeat() {
  const { settings, configured, permission } = await connectionSettings();
  if (!configured || !permission) return;
  const beat = await heartbeatTimer(settings);
  if (beat.ok) await rememberTimer(beat.running);
}

async function syncBadge() {
  const { settings, configured, permission } = await connectionSettings();

  let failure: "unauthorized" | "unreachable" | "other" | null = null;
  let timer: { startedAt: string; projectName: string } | null = null;
  if (configured && permission) {
    const result = await fetchTimer(settings);
    if (result.ok) {
      timer = result.timer;
      if (timer) {
        const beat = await heartbeatTimer(settings);
        if (beat.ok) await rememberTimer(beat.running);
        else await rememberTimer(true);
      } else {
        await rememberTimer(false);
      }
    } else if (result.reason === "unauthorized") {
      failure = "unauthorized";
    } else if (result.reason === "unreachable") {
      failure = "unreachable";
    } else {
      failure = "other";
    }
  }

  const decision = decideBadge({
    configured,
    permission,
    failure,
    timer,
    now: Date.now(),
  });
  if (decision.action === "keep") return;

  await chrome.action.setBadgeBackgroundColor({ color: BADGE_COLOR });
  await chrome.action.setBadgeText({ text: decision.action === "set" ? decision.text : "" });
  await chrome.action.setTitle({
    title: timer ? `UlixDesk timer running: ${timer.projectName}` : "UlixDesk Timer",
  });
}

async function checkRelease() {
  const settings = await readSettings();
  await refreshRelease(settings.serverUrl || (await loadBakedServerUrl()));
}

/** Recreating an alarm restarts its period, so a long one is only created once. */
async function scheduleVersionAlarm() {
  if (await chrome.alarms.get(VERSION_ALARM_NAME)) return;
  await chrome.alarms.create(VERSION_ALARM_NAME, { periodInMinutes: VERSION_PERIOD_MINUTES });
}

function scheduleAlarms() {
  void chrome.alarms.create(ALARM_NAME, { periodInMinutes: ALARM_PERIOD_MINUTES });
  void chrome.alarms.create(HEARTBEAT_ALARM_NAME, { periodInMinutes: HEARTBEAT_PERIOD_MINUTES });
  void scheduleVersionAlarm();
}

function onWake() {
  scheduleAlarms();
  void syncBadge();
  void checkRelease();
}

scheduleAlarms();

chrome.runtime.onInstalled.addListener(() => {
  onWake();
});

chrome.runtime.onStartup.addListener(() => {
  onWake();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) void syncBadge();
  if (alarm.name === VERSION_ALARM_NAME) void checkRelease();
  if (alarm.name !== HEARTBEAT_ALARM_NAME) return;
  void timerMarkedLive().then((live) => {
    if (live) void sendHeartbeat();
  });
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== "object") return false;
  if (message.type === "ensure-access") {
    void ensureAccess({ force: message.force === true }).then(
      (result) => sendResponse(result),
      () => sendResponse({ ok: false, signedOut: false, message: popupCopy.unreachableBody }),
    );
    return true;
  }
  if (message.type === "heartbeat-now") {
    void rememberTimer(true)
      .then(() => sendHeartbeat())
      .then(
        () => sendResponse({ ok: true }),
        () => sendResponse({ ok: false }),
      );
    return true;
  }
  if (message.type === "heartbeat-idle") {
    void rememberTimer(false).then(
      () => sendResponse({ ok: true }),
      () => sendResponse({ ok: false }),
    );
    return true;
  }
  if (message.type !== "refresh-badge") return false;
  void syncBadge().then(
    () => sendResponse({ ok: true }),
    () => sendResponse({ ok: false }),
  );
  return true;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const keys = Object.keys(changes);
  if (keys.every((key) => QUIET_KEYS.has(key))) return;
  void syncBadge();
});
