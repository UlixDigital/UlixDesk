-- Desk Slice 2: invite-only customer support portal.
-- Additive and idempotent. Existing tables and columns stay in place.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'DeskTicketCommentAuthorType') THEN
    CREATE TYPE "DeskTicketCommentAuthorType" AS ENUM ('STAFF', 'CUSTOMER');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS "DeskCustomer" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "company" TEXT,
    "passwordHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "invitedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeskCustomer_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DeskCustomerInvite" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "company" TEXT,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "invitedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeskCustomerInvite_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DeskCustomerSession" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeskCustomerSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "DeskTicketComment" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "authorType" "DeskTicketCommentAuthorType" NOT NULL,
    "staffUserId" TEXT,
    "customerId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeskTicketComment_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "DeskTicket" ADD COLUMN IF NOT EXISTS "customerId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "DeskCustomer_email_key" ON "DeskCustomer"("email");
CREATE INDEX IF NOT EXISTS "DeskCustomer_invitedById_idx" ON "DeskCustomer"("invitedById");
CREATE INDEX IF NOT EXISTS "DeskCustomer_active_idx" ON "DeskCustomer"("active");
CREATE UNIQUE INDEX IF NOT EXISTS "DeskCustomerInvite_tokenHash_key" ON "DeskCustomerInvite"("tokenHash");
CREATE INDEX IF NOT EXISTS "DeskCustomerInvite_email_idx" ON "DeskCustomerInvite"("email");
CREATE INDEX IF NOT EXISTS "DeskCustomerInvite_expiresAt_idx" ON "DeskCustomerInvite"("expiresAt");
CREATE INDEX IF NOT EXISTS "DeskCustomerInvite_invitedById_idx" ON "DeskCustomerInvite"("invitedById");
CREATE UNIQUE INDEX IF NOT EXISTS "DeskCustomerSession_tokenHash_key" ON "DeskCustomerSession"("tokenHash");
CREATE INDEX IF NOT EXISTS "DeskCustomerSession_customerId_idx" ON "DeskCustomerSession"("customerId");
CREATE INDEX IF NOT EXISTS "DeskCustomerSession_expiresAt_idx" ON "DeskCustomerSession"("expiresAt");
CREATE INDEX IF NOT EXISTS "DeskTicketComment_ticketId_createdAt_idx" ON "DeskTicketComment"("ticketId", "createdAt");
CREATE INDEX IF NOT EXISTS "DeskTicketComment_staffUserId_idx" ON "DeskTicketComment"("staffUserId");
CREATE INDEX IF NOT EXISTS "DeskTicketComment_customerId_idx" ON "DeskTicketComment"("customerId");
CREATE INDEX IF NOT EXISTS "DeskTicket_customerId_idx" ON "DeskTicket"("customerId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskCustomer_invitedById_fkey'
  ) THEN
    ALTER TABLE "DeskCustomer"
      ADD CONSTRAINT "DeskCustomer_invitedById_fkey"
      FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskCustomerInvite_invitedById_fkey'
  ) THEN
    ALTER TABLE "DeskCustomerInvite"
      ADD CONSTRAINT "DeskCustomerInvite_invitedById_fkey"
      FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskCustomerSession_customerId_fkey'
  ) THEN
    ALTER TABLE "DeskCustomerSession"
      ADD CONSTRAINT "DeskCustomerSession_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "DeskCustomer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskTicket_customerId_fkey'
  ) THEN
    ALTER TABLE "DeskTicket"
      ADD CONSTRAINT "DeskTicket_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "DeskCustomer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskTicketComment_ticketId_fkey'
  ) THEN
    ALTER TABLE "DeskTicketComment"
      ADD CONSTRAINT "DeskTicketComment_ticketId_fkey"
      FOREIGN KEY ("ticketId") REFERENCES "DeskTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskTicketComment_staffUserId_fkey'
  ) THEN
    ALTER TABLE "DeskTicketComment"
      ADD CONSTRAINT "DeskTicketComment_staffUserId_fkey"
      FOREIGN KEY ("staffUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'DeskTicketComment_customerId_fkey'
  ) THEN
    ALTER TABLE "DeskTicketComment"
      ADD CONSTRAINT "DeskTicketComment_customerId_fkey"
      FOREIGN KEY ("customerId") REFERENCES "DeskCustomer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END
$$;

-- The app role is not the table owner. Grant it the same DML the other tables have.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskCustomer" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskCustomerInvite" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskCustomerSession" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicketComment" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicket" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskCustomer" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskCustomerInvite" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskCustomerSession" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicketComment" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicket" TO ulixdesk_production_app;
  END IF;
END
$$;
