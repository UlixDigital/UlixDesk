import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";
import {
  heartbeatSweeperRunning,
  startHeartbeatSweeper,
  stopHeartbeatSweeper,
} from "@/lib/timer-sweeper";
import {
  DEFAULT_HEARTBEAT_TIMEOUT_SECONDS,
  HEARTBEAT_TIMEOUT_ENV,
  heartbeatStopAt,
  heartbeatTimeoutMs,
  shouldStartHeartbeatSweeper,
} from "@/lib/timer-heartbeat-policy";

afterEach(() => {
  stopHeartbeatSweeper();
  vi.useRealTimers();
});

describe("heartbeat timeout", () => {
  it("defaults to 10 minutes and accepts a positive integer override", () => {
    expect(DEFAULT_HEARTBEAT_TIMEOUT_SECONDS).toBe(600);
    expect(heartbeatTimeoutMs({})).toBe(600_000);
    expect(heartbeatTimeoutMs({ [HEARTBEAT_TIMEOUT_ENV]: "" })).toBe(600_000);
    expect(heartbeatTimeoutMs({ [HEARTBEAT_TIMEOUT_ENV]: "  " })).toBe(600_000);
    expect(heartbeatTimeoutMs({ [HEARTBEAT_TIMEOUT_ENV]: "0" })).toBe(600_000);
    expect(heartbeatTimeoutMs({ [HEARTBEAT_TIMEOUT_ENV]: "-5" })).toBe(600_000);
    expect(heartbeatTimeoutMs({ [HEARTBEAT_TIMEOUT_ENV]: "1.5" })).toBe(600_000);
    expect(heartbeatTimeoutMs({ [HEARTBEAT_TIMEOUT_ENV]: "nope" })).toBe(600_000);
    expect(heartbeatTimeoutMs({ [HEARTBEAT_TIMEOUT_ENV]: "2" })).toBe(2_000);
    expect(heartbeatTimeoutMs({ [HEARTBEAT_TIMEOUT_ENV]: " 600 " })).toBe(600_000);

    const heartbeat = new Date("2026-10-09T12:00:00.000Z");
    expect(heartbeatStopAt(heartbeat, 600_000).toISOString()).toBe("2026-10-09T12:10:00.000Z");
  });

  it("starts the sweeper only for a long-running Node server", () => {
    expect(shouldStartHeartbeatSweeper({ NODE_ENV: "production", NEXT_RUNTIME: "nodejs" })).toBe(true);
    expect(shouldStartHeartbeatSweeper({ NODE_ENV: "development", NEXT_RUNTIME: "nodejs" })).toBe(true);
    expect(shouldStartHeartbeatSweeper({ NODE_ENV: "test", NEXT_RUNTIME: "nodejs" })).toBe(false);
    expect(shouldStartHeartbeatSweeper({ VITEST: "true", NODE_ENV: "production", NEXT_RUNTIME: "nodejs" })).toBe(
      false,
    );
    expect(shouldStartHeartbeatSweeper({ NODE_ENV: "production", NEXT_RUNTIME: "edge" })).toBe(false);
    expect(
      shouldStartHeartbeatSweeper({
        NODE_ENV: "production",
        NEXT_RUNTIME: "nodejs",
        NEXT_PHASE: "phase-production-build",
      }),
    ).toBe(false);
    expect(shouldStartHeartbeatSweeper()).toBe(false);
  });

  it("keeps a single interval and replaces the previous one", async () => {
    vi.useFakeTimers();
    const runs: number[] = [];
    expect(
      startHeartbeatSweeper({
        force: true,
        intervalMs: 20_000,
        run: async () => {
          runs.push(1);
        },
      }),
    ).toBe(true);
    expect(
      startHeartbeatSweeper({
        force: true,
        intervalMs: 20_000,
        run: async () => {
          runs.push(2);
        },
      }),
    ).toBe(true);
    expect(heartbeatSweeperRunning()).toBe(true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(runs).toEqual([2]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(runs).toEqual([2, 2]);
    stopHeartbeatSweeper();
    expect(heartbeatSweeperRunning()).toBe(false);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(runs).toEqual([2, 2]);
  });

  it("does not leave a sweeper running when the server register hook runs under vitest", async () => {
    const savedHosts = process.env.ULIXDESK_APP_HOSTS;
    delete process.env.ULIXDESK_APP_HOSTS;
    try {
      expect(heartbeatSweeperRunning()).toBe(false);
      await register();
      expect(heartbeatSweeperRunning()).toBe(false);
    } finally {
      if (savedHosts === undefined) delete process.env.ULIXDESK_APP_HOSTS;
      else process.env.ULIXDESK_APP_HOSTS = savedHosts;
    }
  });
});
