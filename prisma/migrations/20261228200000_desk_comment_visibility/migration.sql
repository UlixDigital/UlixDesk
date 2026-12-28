-- Desk comment visibility: Internal Notes vs Customer Comments.
-- Additive and idempotent. Existing comments stay PUBLIC so portal threads remain intact.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DeskTicketCommentVisibility') THEN
    CREATE TYPE "DeskTicketCommentVisibility" AS ENUM ('INTERNAL', 'PUBLIC');
  END IF;
END
$$;

ALTER TABLE "DeskTicketComment"
  ADD COLUMN IF NOT EXISTS "visibility" "DeskTicketCommentVisibility" NOT NULL DEFAULT 'PUBLIC';

CREATE INDEX IF NOT EXISTS "DeskTicketComment_ticketId_visibility_createdAt_idx"
  ON "DeskTicketComment"("ticketId", "visibility", "createdAt");

-- The app role is not the table owner. Re-grant DML and use of the new type.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicketComment" TO ulixdesk_staging_app;
    GRANT USAGE ON TYPE "DeskTicketCommentVisibility" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicketComment" TO ulixdesk_production_app;
    GRANT USAGE ON TYPE "DeskTicketCommentVisibility" TO ulixdesk_production_app;
  END IF;
END
$$;
