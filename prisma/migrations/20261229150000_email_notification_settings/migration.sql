-- Email Notifications switches on the workspace settings row.
-- Additive and idempotent. Every flow starts on, and re-running keeps a saved "off".

ALTER TABLE "WorkspaceSettings" ADD COLUMN IF NOT EXISTS "emailInvoicesEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "WorkspaceSettings" ADD COLUMN IF NOT EXISTS "emailPortalInvitesEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "WorkspaceSettings" ADD COLUMN IF NOT EXISTS "emailTicketUpdatesEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "WorkspaceSettings" ADD COLUMN IF NOT EXISTS "emailTeamInvitesEnabled" BOOLEAN NOT NULL DEFAULT true;

-- The app role is not the table owner. Preserve the DML grants used by the other tables.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "WorkspaceSettings" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "WorkspaceSettings" TO ulixdesk_production_app;
  END IF;
END
$$;
