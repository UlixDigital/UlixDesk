-- Support SLA tracking on Desk tickets: first response, resolution, and reopens.
-- Additive and idempotent. Re-running keeps every value already recorded.

ALTER TABLE "DeskTicket" ADD COLUMN IF NOT EXISTS "firstRespondedAt" TIMESTAMP(3);
ALTER TABLE "DeskTicket" ADD COLUMN IF NOT EXISTS "resolvedAt" TIMESTAMP(3);
ALTER TABLE "DeskTicket" ADD COLUMN IF NOT EXISTS "reopenedCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DeskTicket" ADD COLUMN IF NOT EXISTS "reopenedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "DeskTicket_firstRespondedAt_idx" ON "DeskTicket"("firstRespondedAt");
CREATE INDEX IF NOT EXISTS "DeskTicket_resolvedAt_idx" ON "DeskTicket"("resolvedAt");
CREATE INDEX IF NOT EXISTS "DeskTicket_reopenedAt_idx" ON "DeskTicket"("reopenedAt");

-- First response is the earliest customer-facing staff comment. Internal notes do not count.
UPDATE "DeskTicket" AS ticket
SET "firstRespondedAt" = reply."first"
FROM (
  SELECT "ticketId", MIN("createdAt") AS "first"
  FROM "DeskTicketComment"
  WHERE "authorType"::text = 'STAFF' AND "visibility"::text = 'PUBLIC'
  GROUP BY "ticketId"
) AS reply
WHERE ticket."id" = reply."ticketId" AND ticket."firstRespondedAt" IS NULL;

-- There is no status history, so the last update is the closest record of when a
-- completed ticket was resolved. Raw SQL leaves "updatedAt" itself unchanged.
UPDATE "DeskTicket"
SET "resolvedAt" = "updatedAt"
WHERE "status"::text = 'COMPLETED' AND "resolvedAt" IS NULL;

-- The app role is not the table owner. Preserve the DML grants used by the other tables.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicket" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicketComment" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicket" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicketComment" TO ulixdesk_production_app;
  END IF;
END
$$;
