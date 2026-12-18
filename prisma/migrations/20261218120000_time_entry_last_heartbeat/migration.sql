-- Chrome extension liveness for a running timer.
-- Null on existing rows and on timers the extension is not heartbeating,
-- including timers started only in the web app.

ALTER TABLE "TimeEntry" ADD COLUMN "lastHeartbeatAt" TIMESTAMP(3);

CREATE INDEX "TimeEntry_lastHeartbeatAt_idx" ON "TimeEntry"("lastHeartbeatAt");
