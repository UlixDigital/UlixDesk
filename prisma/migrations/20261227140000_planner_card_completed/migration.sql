-- Mark Planner board cards complete. Existing cards stay incomplete.
-- Additive and idempotent so a retry cannot fail on columns that already exist.

ALTER TABLE "PlannerCard" ADD COLUMN IF NOT EXISTS "completed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PlannerCard" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);
