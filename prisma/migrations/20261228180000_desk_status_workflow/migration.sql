-- Desk status workflow: replace the JSM statuses with the ten Desk statuses.
-- Legacy rows are mapped before the old enum is dropped. Re-running is a no-op.

DO $$
DECLARE
  labels TEXT[];
BEGIN
  SELECT array_agg(enumlabel::text) INTO labels
  FROM pg_enum
  WHERE enumtypid = to_regtype('"DeskTicketStatus"');

  IF NOT (
    'OPEN' = ANY (labels)
    AND 'IN_PROGRESS' = ANY (labels)
    AND NOT 'WAITING_TO_START' = ANY (labels)
    AND NOT 'TASK_IN_PROGRESS' = ANY (labels)
  ) THEN
    CREATE TYPE "DeskTicketStatus_new" AS ENUM (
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
    );

    ALTER TABLE "DeskTicket" ALTER COLUMN "status" DROP DEFAULT;

    ALTER TABLE "DeskTicket"
      ALTER COLUMN "status" TYPE "DeskTicketStatus_new"
      USING (
        CASE "status"::text
          WHEN 'WAITING_TO_START' THEN 'OPEN'
          WHEN 'TASK_IN_PROGRESS' THEN 'IN_PROGRESS'
          WHEN 'SUPPORT_NEEDED_FROM_TEAM_LEAD' THEN 'ESCALATED_TO_TEAM_LEAD'
          WHEN 'UNDER_REVIEW' THEN 'HUMAN_QA'
          WHEN 'COMPLETED_BY_DEV_TEAM' THEN 'HUMAN_QA'
          WHEN 'ON_HOLD' THEN 'IN_PROGRESS'
          WHEN 'DONE' THEN 'COMPLETED'
          ELSE "status"::text
        END
      )::"DeskTicketStatus_new";

    DROP TYPE "DeskTicketStatus";
    ALTER TYPE "DeskTicketStatus_new" RENAME TO "DeskTicketStatus";

    ALTER TABLE "DeskTicket" ALTER COLUMN "status" SET DEFAULT 'OPEN'::"DeskTicketStatus";
  END IF;
END
$$;

-- The app role is not the table owner. Re-grant its DML and use of the new type.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicket" TO ulixdesk_staging_app;
    GRANT USAGE ON TYPE "DeskTicketStatus" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "DeskTicket" TO ulixdesk_production_app;
    GRANT USAGE ON TYPE "DeskTicketStatus" TO ulixdesk_production_app;
  END IF;
END
$$;
