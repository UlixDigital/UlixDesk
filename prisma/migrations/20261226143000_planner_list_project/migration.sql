-- Optional project link on Planner lists. Existing card and inbox headline /
-- projectId columns stay in place and unused so staging rows remain intact.

ALTER TABLE "PlannerList" ADD COLUMN "projectId" TEXT;

CREATE INDEX "PlannerList_projectId_idx" ON "PlannerList"("projectId");

ALTER TABLE "PlannerList" ADD CONSTRAINT "PlannerList_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Per-user Dark/Light preference. Existing rows default to dark.
ALTER TABLE "User" ADD COLUMN "themePreference" TEXT NOT NULL DEFAULT 'dark';

ALTER TABLE "User" ADD CONSTRAINT "User_themePreference_check" CHECK ("themePreference" IN ('dark', 'light'));
