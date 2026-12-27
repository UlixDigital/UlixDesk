-- Private multi-account Gmail inbox for Planner.
-- Connected accounts and synced items stay scoped to userId.
-- Tokens are stored only as AES-256-GCM ciphertext.

ALTER TABLE "PlannerInboxItem" ADD COLUMN "source" TEXT;
ALTER TABLE "PlannerInboxItem" ADD COLUMN "externalId" TEXT;
ALTER TABLE "PlannerInboxItem" ADD COLUMN "gmailAccountId" TEXT;
ALTER TABLE "PlannerInboxItem" ADD COLUMN "sender" TEXT;
ALTER TABLE "PlannerInboxItem" ADD COLUMN "receivedAt" TIMESTAMP(3);
ALTER TABLE "PlannerInboxItem" ADD COLUMN "externalUrl" TEXT;
ALTER TABLE "PlannerInboxItem" ADD COLUMN "accountEmail" TEXT;

CREATE TABLE "PlannerGmailAccount" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "accessTokenCipher" TEXT NOT NULL,
    "accessTokenNonce" TEXT NOT NULL,
    "refreshTokenCipher" TEXT NOT NULL,
    "refreshTokenNonce" TEXT NOT NULL,
    "tokenExpiresAt" TIMESTAMP(3),
    "filterMode" TEXT NOT NULL DEFAULT 'PRIMARY',
    "filterLabel" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CONNECTED',
    "lastSyncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlannerGmailAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlannerInboxDismissed" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlannerInboxDismissed_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlannerGmailAccount_userId_email_key" ON "PlannerGmailAccount"("userId", "email");
CREATE INDEX "PlannerGmailAccount_userId_idx" ON "PlannerGmailAccount"("userId");
CREATE UNIQUE INDEX "PlannerInboxItem_userId_source_externalId_key" ON "PlannerInboxItem"("userId", "source", "externalId");
CREATE INDEX "PlannerInboxItem_gmailAccountId_idx" ON "PlannerInboxItem"("gmailAccountId");
CREATE UNIQUE INDEX "PlannerInboxDismissed_userId_source_externalId_key" ON "PlannerInboxDismissed"("userId", "source", "externalId");
CREATE INDEX "PlannerInboxDismissed_userId_idx" ON "PlannerInboxDismissed"("userId");

ALTER TABLE "PlannerGmailAccount" ADD CONSTRAINT "PlannerGmailAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerInboxItem" ADD CONSTRAINT "PlannerInboxItem_gmailAccountId_fkey" FOREIGN KEY ("gmailAccountId") REFERENCES "PlannerGmailAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PlannerInboxDismissed" ADD CONSTRAINT "PlannerInboxDismissed_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PlannerGmailAccount" ADD CONSTRAINT "PlannerGmailAccount_filterMode_check" CHECK ("filterMode" IN ('PRIMARY', 'STARRED', 'LABEL'));
ALTER TABLE "PlannerGmailAccount" ADD CONSTRAINT "PlannerGmailAccount_status_check" CHECK ("status" IN ('CONNECTED', 'NEEDS_RECONNECT'));
ALTER TABLE "PlannerGmailAccount" ADD CONSTRAINT "PlannerGmailAccount_email_check" CHECK (
    char_length(btrim("email")) > 0 AND char_length("email") <= 320
);
ALTER TABLE "PlannerInboxItem" ADD CONSTRAINT "PlannerInboxItem_source_check" CHECK (
    "source" IS NULL OR "source" IN ('GMAIL')
);

-- The app role is not the table owner. Grant it the same DML the other tables have.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerGmailAccount" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerInboxDismissed" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerGmailAccount" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerInboxDismissed" TO ulixdesk_production_app;
  END IF;
END
$$;
