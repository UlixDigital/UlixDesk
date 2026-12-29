-- Project task detail parity with Support Queue tickets.
-- Additive and idempotent. Every new "Todo" column is nullable, and existing rows are not rewritten.

ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "detailsHtml" TEXT;
ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "websiteUrl" TEXT;
ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "dueDate" TIMESTAMP(3);
ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "reporterId" TEXT;
ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "reporterEmail" TEXT;
ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "customerId" TEXT;
ALTER TABLE "Todo" ADD COLUMN IF NOT EXISTS "source" TEXT;

CREATE INDEX IF NOT EXISTS "Todo_dueDate_idx" ON "Todo"("dueDate");
CREATE INDEX IF NOT EXISTS "Todo_reporterId_idx" ON "Todo"("reporterId");
CREATE INDEX IF NOT EXISTS "Todo_customerId_idx" ON "Todo"("customerId");

DO $$
BEGIN
  CREATE TYPE "TodoCommentVisibility" AS ENUM ('INTERNAL', 'CUSTOMER');
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS "TodoComment" (
    "id" TEXT NOT NULL,
    "todoId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "visibility" "TodoCommentVisibility" NOT NULL DEFAULT 'INTERNAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TodoComment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "TodoAttachment" (
    "id" TEXT NOT NULL,
    "todoId" TEXT NOT NULL,
    "uploadedById" TEXT,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "content" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TodoAttachment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "TodoComment_todoId_createdAt_idx" ON "TodoComment"("todoId", "createdAt");
CREATE INDEX IF NOT EXISTS "TodoComment_authorId_idx" ON "TodoComment"("authorId");
CREATE INDEX IF NOT EXISTS "TodoAttachment_todoId_idx" ON "TodoAttachment"("todoId");
CREATE INDEX IF NOT EXISTS "TodoAttachment_uploadedById_idx" ON "TodoAttachment"("uploadedById");

DO $$
BEGIN
  ALTER TABLE "Todo" ADD CONSTRAINT "Todo_reporterId_fkey"
    FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE "Todo" ADD CONSTRAINT "Todo_customerId_fkey"
    FOREIGN KEY ("customerId") REFERENCES "DeskCustomer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE "TodoComment" ADD CONSTRAINT "TodoComment_todoId_fkey"
    FOREIGN KEY ("todoId") REFERENCES "Todo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE "TodoComment" ADD CONSTRAINT "TodoComment_authorId_fkey"
    FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE "TodoAttachment" ADD CONSTRAINT "TodoAttachment_todoId_fkey"
    FOREIGN KEY ("todoId") REFERENCES "Todo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

DO $$
BEGIN
  ALTER TABLE "TodoAttachment" ADD CONSTRAINT "TodoAttachment_uploadedById_fkey"
    FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END
$$;

-- The app role is not the table owner. Grant it the same DML the other tables have.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Todo" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "TodoComment" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "TodoAttachment" TO ulixdesk_staging_app;
    GRANT USAGE ON TYPE "TodoCommentVisibility" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "Todo" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "TodoComment" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "TodoAttachment" TO ulixdesk_production_app;
    GRANT USAGE ON TYPE "TodoCommentVisibility" TO ulixdesk_production_app;
  END IF;
END
$$;
