/** Seconds without a Chrome extension heartbeat before a tracked timer stops. */
export const HEARTBEAT_TIMEOUT_ENV = "ULIXDESK_TIMER_HEARTBEAT_TIMEOUT_SECONDS";

/** 10 minutes. Used when the env var is unset, blank, or not a positive integer. */
export const DEFAULT_HEARTBEAT_TIMEOUT_SECONDS = 600;

/** How often the server looks for extension timers whose heartbeat has expired. */
export const HEARTBEAT_SWEEP_INTERVAL_MS = 20_000;

const POSITIVE_INTEGER = /^[1-9]\d*$/;

export function heartbeatTimeoutMs(env: NodeJS.ProcessEnv = process.env) {
  const raw = env[HEARTBEAT_TIMEOUT_ENV];
  if (raw === undefined) return DEFAULT_HEARTBEAT_TIMEOUT_SECONDS * 1000;
  const trimmed = raw.trim();
  if (!POSITIVE_INTEGER.test(trimmed)) return DEFAULT_HEARTBEAT_TIMEOUT_SECONDS * 1000;
  const seconds = Number(trimmed);
  if (!Number.isSafeInteger(seconds)) return DEFAULT_HEARTBEAT_TIMEOUT_SECONDS * 1000;
  const ms = seconds * 1000;
  if (!Number.isSafeInteger(ms)) return DEFAULT_HEARTBEAT_TIMEOUT_SECONDS * 1000;
  return ms;
}

/** The timer ends at this instant. Sweeper delay does not move it. */
export function heartbeatStopAt(lastHeartbeatAt: Date, timeoutMs: number) {
  return new Date(lastHeartbeatAt.getTime() + timeoutMs);
}

/**
 * The interval belongs to the long-running Node server.
 * Tests, the edge bundle, and `next build` must not keep one.
 */
export function shouldStartHeartbeatSweeper(env: NodeJS.ProcessEnv = process.env) {
  if (env.NEXT_RUNTIME === "edge") return false;
  if (env.VITEST === "true" || env.NODE_ENV === "test") return false;
  if (env.NEXT_PHASE === "phase-production-build") return false;
  return true;
}
