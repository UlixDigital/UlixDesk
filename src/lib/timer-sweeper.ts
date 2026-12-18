import { settleExpiredExtensionTimers } from "@/lib/time-entries";
import {
  HEARTBEAT_SWEEP_INTERVAL_MS,
  shouldStartHeartbeatSweeper,
} from "@/lib/timer-heartbeat-policy";

const SWEEP_KEY = "__ulixdeskHeartbeatSweep";

type SweepGlobal = typeof globalThis & {
  [SWEEP_KEY]?: ReturnType<typeof setInterval>;
};

function sweepSlot() {
  return globalThis as SweepGlobal;
}

export function heartbeatSweeperRunning() {
  return Boolean(sweepSlot()[SWEEP_KEY]);
}

export function stopHeartbeatSweeper() {
  const existing = sweepSlot()[SWEEP_KEY];
  if (!existing) return;
  clearInterval(existing);
  delete sweepSlot()[SWEEP_KEY];
}

/**
 * One interval per process. A second call, including a dev reload, replaces it.
 * `unref` lets `next build` exit if this ever starts there.
 */
export function startHeartbeatSweeper(options?: {
  force?: boolean;
  intervalMs?: number;
  run?: () => Promise<unknown>;
}) {
  if (!options?.force && !shouldStartHeartbeatSweeper()) return false;
  stopHeartbeatSweeper();
  const run = options?.run ?? (() => settleExpiredExtensionTimers());
  const interval = setInterval(() => {
    void run().catch(() => {
      console.error("Failed to stop extension timers after the heartbeat timed out.");
    });
  }, options?.intervalMs ?? HEARTBEAT_SWEEP_INTERVAL_MS);
  interval.unref?.();
  sweepSlot()[SWEEP_KEY] = interval;
  return true;
}
