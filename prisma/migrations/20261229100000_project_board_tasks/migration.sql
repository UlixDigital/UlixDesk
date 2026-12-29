-- Project board fields on Todo. Idempotent. Existing done rows become COMPLETED.
-- Other existing rows stay OPEN. Re-running does not overwrite a later board status.

ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "boardStatus" TEXT NOT NULL DEFAULT 'OPEN';
ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "inBacklog" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "priority" TEXT NOT NULL DEFAULT 'MEDIUM';

UPDATE "Todo"
SET "boardStatus" = 'COMPLETED'
WHERE "status" = 'done' AND "boardStatus" = 'OPEN';

ALTER TABLE "Todo" DROP CONSTRAINT IF EXISTS "Todo_boardStatus_check";
ALTER TABLE "Todo" ADD CONSTRAINT "Todo_boardStatus_check" CHECK (
    "boardStatus" IN (
        'OPEN',
        'IN_PROGRESS',
        'AI_REVIEW',
        'HUMAN_QA',
        'CHANGES_REQUIRED',
        'COMPLETED',
        'ESCALATED_TO_TEAM_LEAD',
        'WAITING_FOR_CUSTOMER',
        'CUSTOMER_RESPONDED',
        'CANCELLED'
    )
);

ALTER TABLE "Todo" DROP CONSTRAINT IF EXISTS "Todo_priority_check";
ALTER TABLE "Todo" ADD CONSTRAINT "Todo_priority_check" CHECK (
    "priority" IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')
);

CREATE INDEX IF NOT EXISTS "Todo_boardStatus_idx" ON "Todo"("boardStatus");
CREATE INDEX IF NOT EXISTS "Todo_inBacklog_idx" ON "Todo"("inBacklog");
CREATE INDEX IF NOT EXISTS "Todo_priority_idx" ON "Todo"("priority");

-- The app role is not the table owner. Preserve the DML grants used by the other tables.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Todo" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Todo" TO ulixdesk_production_app;
  END IF;
END
$$;
