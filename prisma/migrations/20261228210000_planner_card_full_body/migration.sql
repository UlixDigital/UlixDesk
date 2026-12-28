-- Planner cards hold a full email body, and keep where a Gmail card came from.
-- Idempotent. The description checks are only relaxed (100 -> 50000 characters),
-- the new columns are nullable, and no existing row changes.

ALTER TABLE "PlannerCard" ADD COLUMN IF NOT EXISTS "source" TEXT;
ALTER TABLE "PlannerCard" ADD COLUMN IF NOT EXISTS "sender" TEXT;
ALTER TABLE "PlannerCard" ADD COLUMN IF NOT EXISTS "receivedAt" TIMESTAMP(3);
ALTER TABLE "PlannerCard" ADD COLUMN IF NOT EXISTS "externalUrl" TEXT;
ALTER TABLE "PlannerCard" ADD COLUMN IF NOT EXISTS "accountEmail" TEXT;

ALTER TABLE "PlannerCard" DROP CONSTRAINT IF EXISTS "PlannerCard_shortDescription_check";
ALTER TABLE "PlannerCard" ADD CONSTRAINT "PlannerCard_shortDescription_check" CHECK (
    "shortDescription" IS NULL OR char_length("shortDescription") <= 50000
);

ALTER TABLE "PlannerInboxItem" DROP CONSTRAINT IF EXISTS "PlannerInboxItem_shortDescription_check";
ALTER TABLE "PlannerInboxItem" ADD CONSTRAINT "PlannerInboxItem_shortDescription_check" CHECK (
    "shortDescription" IS NULL OR char_length("shortDescription") <= 50000
);

-- The app role is not the table owner. Preserve the DML grants used by the other tables.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerCard" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerInboxItem" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerCard" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerInboxItem" TO ulixdesk_production_app;
  END IF;
END
$$;
