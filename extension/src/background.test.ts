import { beforeEach, describe, expect, it, vi } from "vitest";

type AlarmListener = (alarm: { name: string }) => void;
type WakeListener = () => void;
type MessageListener = (
  message: unknown,
  sender: unknown,
  sendResponse: (response: unknown) => void,
) => boolean | void;

const harness = vi.hoisted(() => {
  const alarmListeners: AlarmListener[] = [];
  const startupListeners: WakeListener[] = [];
  const installedListeners: WakeListener[] = [];
  const messageListeners: MessageListener[] = [];
  const store: Record<string, unknown> = {};
  const chromeMock = {
    alarms: {
      create: vi.fn(async () => undefined),
      get: vi.fn(async () => undefined),
      onAlarm: {
        addListener(fn: AlarmListener) {
          alarmListeners.push(fn);
        },
      },
    },
    runtime: {
      onInstalled: {
        addListener(fn: WakeListener) {
          installedListeners.push(fn);
        },
      },
      onStartup: {
        addListener(fn: WakeListener) {
          startupListeners.push(fn);
        },
      },
      onMessage: {
        addListener(fn: MessageListener) {
          messageListeners.push(fn);
        },
      },
      sendMessage: vi.fn(),
    },
    action: {
      setBadgeBackgroundColor: vi.fn(async () => undefined),
      setBadgeText: vi.fn(async () => undefined),
      setTitle: vi.fn(async () => undefined),
    },
    permissions: {
      contains: vi.fn(async () => true),
    },
    storage: {
      local: {
        get: vi.fn(async (keys?: string | string[]) => {
          if (typeof keys === "string") return { [keys]: store[keys] };
          if (Array.isArray(keys)) {
            const out: Record<string, unknown> = {};
            for (const key of keys) out[key] = store[key];
            return out;
          }
          return { ...store };
        }),
        set: vi.fn(async (items: Record<string, unknown>) => {
          Object.assign(store, items);
        }),
      },
      onChanged: {
        addListener: vi.fn(),
      },
    },
  };
  (globalThis as { chrome?: typeof chromeMock }).chrome = chromeMock;
  return { alarmListeners, startupListeners, installedListeners, messageListeners, store, chromeMock };
});

vi.mock("./api", () => ({
  fetchTimer: vi.fn(),
  heartbeatTimer: vi.fn(),
  fetchExtensionVersion: vi.fn(async () => null),
}));

vi.mock("./credentials", () => ({
  ensureAccess: vi.fn(),
}));

import { fetchExtensionVersion, fetchTimer, heartbeatTimer } from "./api";
import {
  ALARM_NAME,
  ALARM_PERIOD_MINUTES,
  HEARTBEAT_ALARM_NAME,
  HEARTBEAT_PERIOD_MINUTES,
  TIMER_LIVE_KEY,
  VERSION_ALARM_NAME,
  VERSION_PERIOD_MINUTES,
} from "./background";
import { ensureAccess } from "./credentials";

const settings = {
  serverUrl: "http://127.0.0.1:3000",
  token: "ulixdesk_token",
  refreshToken: "",
  accessExpiresAt: "",
  userName: "",
  userEmail: "",
  lastProjectId: "",
};

const runningTimer = {
  id: "timer-1",
  projectId: "website",
  projectName: "Website",
  clientName: null,
  startedAt: "2026-10-09T12:00:00.000Z",
  billable: true,
  note: null,
  source: "timer",
};

function alarmPeriods() {
  return harness.chromeMock.alarms.create.mock.calls.map((call) => {
    const [name, info] = call as [string, { periodInMinutes: number }];
    return { name, periodInMinutes: info.periodInMinutes };
  });
}

beforeEach(() => {
  for (const key of Object.keys(harness.store)) delete harness.store[key];
  vi.mocked(fetchTimer).mockReset();
  vi.mocked(heartbeatTimer).mockReset();
  vi.mocked(ensureAccess).mockReset();
  vi.mocked(ensureAccess).mockResolvedValue({ ok: true, settings });
  harness.chromeMock.permissions.contains.mockResolvedValue(true);
  vi.mocked(heartbeatTimer).mockResolvedValue({ ok: true, running: true });
});

describe("extension heartbeat scheduling", () => {
  it("schedules a 30 second heartbeat alarm and the badge sync", () => {
    expect(HEARTBEAT_PERIOD_MINUTES).toBe(0.5);
    expect(ALARM_PERIOD_MINUTES).toBe(1);
    expect(alarmPeriods()).toEqual(
      expect.arrayContaining([
        { name: HEARTBEAT_ALARM_NAME, periodInMinutes: 0.5 },
        { name: ALARM_NAME, periodInMinutes: 1 },
      ]),
    );
  });

  it("checks the published version on startup and on its own alarm", async () => {
    expect(alarmPeriods()).toContainEqual({ name: VERSION_ALARM_NAME, periodInMinutes: VERSION_PERIOD_MINUTES });
    vi.mocked(fetchTimer).mockResolvedValue({ ok: true, timer: null });
    harness.store.serverUrl = settings.serverUrl;
    vi.mocked(fetchExtensionVersion).mockResolvedValue({
      body: {
        latestVersion: "0.3.0",
        releasedAt: "2027-01-01T00:00:00.000Z",
        graceDays: 3,
        downloadUrl: "/api/extension/download",
      },
    });
    harness.startupListeners[0]?.();
    await vi.waitFor(() => expect(harness.store.ulixdeskRelease).toMatchObject({ latestVersion: "0.3.0" }));

    vi.mocked(fetchExtensionVersion).mockClear();
    harness.alarmListeners[0]?.({ name: VERSION_ALARM_NAME });
    await vi.waitFor(() => expect(fetchExtensionVersion).toHaveBeenCalledWith(settings.serverUrl, expect.any(Function)));
  });

  it("heartbeats immediately on startup when a timer is already running", async () => {
    vi.mocked(fetchTimer).mockResolvedValue({ ok: true, timer: runningTimer });
    harness.startupListeners[0]?.();
    await vi.waitFor(() => expect(heartbeatTimer).toHaveBeenCalledTimes(1));
    expect(harness.store[TIMER_LIVE_KEY]).toBe(true);
    expect(alarmPeriods().filter((alarm) => alarm.name === HEARTBEAT_ALARM_NAME).length).toBeGreaterThan(1);
  });

  it("does not keep heartbeating after startup finds no timer", async () => {
    vi.mocked(fetchTimer).mockResolvedValue({ ok: true, timer: null });
    harness.installedListeners[0]?.();
    await vi.waitFor(() => expect(harness.store[TIMER_LIVE_KEY]).toBe(false));
    expect(heartbeatTimer).not.toHaveBeenCalled();

    harness.alarmListeners[0]?.({ name: HEARTBEAT_ALARM_NAME });
    await Promise.resolve();
    await Promise.resolve();
    expect(heartbeatTimer).not.toHaveBeenCalled();
  });

  it("sends a heartbeat on the alarm and on timer start, then stops after a manual stop", async () => {
    harness.store[TIMER_LIVE_KEY] = true;
    vi.mocked(heartbeatTimer).mockResolvedValue({ ok: true, running: true });
    harness.alarmListeners[0]?.({ name: HEARTBEAT_ALARM_NAME });
    await vi.waitFor(() => expect(heartbeatTimer).toHaveBeenCalledTimes(1));

    vi.mocked(heartbeatTimer).mockClear();
    harness.store[TIMER_LIVE_KEY] = false;
    const responses: unknown[] = [];
    const pending = harness.messageListeners[0]?.({ type: "heartbeat-now" }, {}, (response) => {
      responses.push(response);
    });
    expect(pending).toBe(true);
    await vi.waitFor(() => expect(responses).toEqual([{ ok: true }]));
    expect(heartbeatTimer).toHaveBeenCalledTimes(1);
    expect(harness.store[TIMER_LIVE_KEY]).toBe(true);

    vi.mocked(heartbeatTimer).mockResolvedValue({ ok: true, running: false });
    const stopped: unknown[] = [];
    harness.messageListeners[0]?.({ type: "heartbeat-idle" }, {}, (response) => {
      stopped.push(response);
    });
    await vi.waitFor(() => expect(stopped).toEqual([{ ok: true }]));
    expect(harness.store[TIMER_LIVE_KEY]).toBe(false);
    vi.mocked(heartbeatTimer).mockClear();
    harness.alarmListeners[0]?.({ name: HEARTBEAT_ALARM_NAME });
    await Promise.resolve();
    await Promise.resolve();
    expect(heartbeatTimer).not.toHaveBeenCalled();
  });
});
