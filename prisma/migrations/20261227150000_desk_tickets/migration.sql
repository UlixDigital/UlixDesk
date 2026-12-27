-- Desk Slice 1: internal staff support tickets and attachments.
-- Additive and idempotent. Existing tables and columns stay in place.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DeskTicketUrgency') THEN
    CREATE TYPE "DeskTicketUrgency" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DeskTicketSource') THEN
    CREATE TYPE "DeskTicketSource" AS ENUM ('INTERNAL', 'PORTAL');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DeskTicketStatus') THEN
    CREATE TYPE "DeskTicketStatus" AS ENUM (
      'WAITING_TO_START',
      'TASK_IN_PROGRESS',
      'ON_HOLD',
      'CHANGES_REQUIRED',
      'SUPPORT_NEEDED_FROM_TEAM_LEAD',
      'UNDER_REVIEW',
      'COMPLETED_BY_DEV_TEAM',
      'AI_REVIEW',
      'WAITING_FOR_CUSTOMER',
      'CUSTOMER_RESPONDED',
      'CANCELLED',
      'DONE'
    );
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS "DeskTicket" (
    "id" TEXT NOT NULL,
    "ticketNumber" SERIAL NOT NULL,
    "reporterEmail" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "websiteUrl" TEXT,
    "detailsHtml" TEXT,
    "detailsText" TEXT,
    "dueDate" TIMESTAMP(3),
    "urgency" "DeskTicketUrgency",
    "status" "DeskTicketStatus" NOT NULL DEFAULT 'WAITING_TO_START',
    "assigneeId" TEXT,
    "createdById" TEXT,
    "source" "DeskTicketSource" NOT NULL DEFAULT 'INTERNAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeskTicket_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DeskTicketAttachment" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeskTicketAttachment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DeskTicket_ticketNumber_key" ON "DeskTicket"("ticketNumber");
CREATE INDEX IF NOT EXISTS "DeskTicket_status_idx" ON "DeskTicket"("status");
CREATE INDEX IF NOT EXISTS "DeskTicket_urgency_idx" ON "DeskTicket"("urgency");
CREATE INDEX IF NOT EXISTS "DeskTicket_assigneeId_idx" ON "DeskTicket"("assigneeId");
CREATE INDEX IF NOT EXISTS "DeskTicket_createdAt_idx" ON "DeskTicket"("createdAt");
CREATE INDEX IF NOT EXISTS "DeskTicketAttachment_ticketId_idx" ON "DeskTicketAttachment"("ticketId");
CREATE INDEX IF NOT EXISTS "DeskTicketAttachment_uploadedById_idx" ON "DeskTicketAttachment"("uploadedById");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskTicket_assigneeId_fkey'
  ) THEN
    ALTER TABLE "DeskTicket"
      ADD CONSTRAINT "DeskTicket_assigneeId_fkey"
      FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskTicket_createdById_fkey'
  ) THEN
    ALTER TABLE "DeskTicket"
      ADD CONSTRAINT "DeskTicket_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskTicketAttachment_ticketId_fkey'
  ) THEN
    ALTER TABLE "DeskTicketAttachment"
      ADD CONSTRAINT "DeskTicketAttachment_ticketId_fkey"
      FOREIGN KEY ("ticketId") REFERENCES "DeskTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskTicketAttachment_uploadedById_fkey'
  ) THEN
    ALTER TABLE "DeskTicketAttachment"
      ADD CONSTRAINT "DeskTicketAttachment_uploadedById_fkey"
      FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

-- The app role is not the table owner. Grant it the same DML the other tables have.
-- ticketNumber uses a SERIAL sequence, so the app role also needs sequence usage.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicket" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicketAttachment" TO ulixdesk_staging_app;
    IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 'DeskTicket_ticketNumber_seq') THEN
      GRANT USAGE, SELECT ON SEQUENCE "DeskTicket_ticketNumber_seq" TO ulixdesk_staging_app;
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicket" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicketAttachment" TO ulixdesk_production_app;
    IF EXISTS (SELECT 1 FROM pg_class WHERE relkind = 'S' AND relname = 'DeskTicket_ticketNumber_seq') THEN
      GRANT USAGE, SELECT ON SEQUENCE "DeskTicket_ticketNumber_seq" TO ulixdesk_production_app;
    END IF;
  END IF;
END
$$;
