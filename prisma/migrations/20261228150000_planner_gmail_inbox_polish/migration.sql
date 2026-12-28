-- Planner Gmail inbox polish: All Inbox filter and stored email bodies.
-- Additive and idempotent. Existing filter choices and rows stay in place.
-- New Gmail accounts default to All Inbox. emailBody is null until a sync or
-- an on-demand read stores the sanitized body.

ALTER TABLE "PlannerInboxItem" ADD COLUMN IF NOT EXISTS "emailBody" TEXT;

ALTER TABLE "PlannerGmailAccount" ALTER COLUMN "filterMode" SET DEFAULT 'ALL_INBOX';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'PlannerGmailAccount_filterMode_check'
  ) THEN
    ALTER TABLE "PlannerGmailAccount" DROP CONSTRAINT "PlannerGmailAccount_filterMode_check";
  END IF;
  ALTER TABLE "PlannerGmailAccount"
    ADD CONSTRAINT "PlannerGmailAccount_filterMode_check"
    CHECK ("filterMode" IN ('ALL_INBOX', 'PRIMARY', 'STARRED', 'LABEL'));
END
$$;

-- The app role is not the table owner. Preserve the DML grants used by the other tables.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerInboxItem" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerGmailAccount" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerInboxItem" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerGmailAccount" TO ulixdesk_production_app;
  END IF;
END
$$;
