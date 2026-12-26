-- Planner boards, lists, cards, personal inbox, and recent board views.
-- Private boards stay creator-only. Shared boards stay invite-only.
-- Inbox rows are scoped to userId. Project links clear when a project is deleted.

CREATE TABLE "PlannerBoard" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'private',
    "background" TEXT NOT NULL DEFAULT 'indigo-magenta',
    "createdById" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlannerBoard_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlannerBoardMember" (
    "boardId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlannerBoardMember_pkey" PRIMARY KEY ("boardId","userId")
);

CREATE TABLE "PlannerBoardView" (
    "userId" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "lastViewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlannerBoardView_pkey" PRIMARY KEY ("userId","boardId")
);

CREATE TABLE "PlannerList" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlannerList_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlannerCard" (
    "id" TEXT NOT NULL,
    "listId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "headline" TEXT,
    "projectId" TEXT,
    "shortDescription" TEXT,
    "position" INTEGER NOT NULL,
    "createdById" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlannerCard_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PlannerInboxItem" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "headline" TEXT,
    "projectId" TEXT,
    "shortDescription" TEXT,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlannerInboxItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PlannerBoard_createdById_idx" ON "PlannerBoard"("createdById");
CREATE INDEX "PlannerBoard_visibility_idx" ON "PlannerBoard"("visibility");
CREATE INDEX "PlannerBoard_archivedAt_idx" ON "PlannerBoard"("archivedAt");
CREATE INDEX "PlannerBoardMember_userId_idx" ON "PlannerBoardMember"("userId");
CREATE INDEX "PlannerBoardView_userId_lastViewedAt_idx" ON "PlannerBoardView"("userId", "lastViewedAt");
CREATE INDEX "PlannerList_boardId_position_idx" ON "PlannerList"("boardId", "position");
CREATE INDEX "PlannerList_archivedAt_idx" ON "PlannerList"("archivedAt");
CREATE INDEX "PlannerCard_listId_position_idx" ON "PlannerCard"("listId", "position");
CREATE INDEX "PlannerCard_projectId_idx" ON "PlannerCard"("projectId");
CREATE INDEX "PlannerCard_createdById_idx" ON "PlannerCard"("createdById");
CREATE INDEX "PlannerInboxItem_userId_position_idx" ON "PlannerInboxItem"("userId", "position");
CREATE INDEX "PlannerInboxItem_projectId_idx" ON "PlannerInboxItem"("projectId");

ALTER TABLE "PlannerBoard" ADD CONSTRAINT "PlannerBoard_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlannerBoardMember" ADD CONSTRAINT "PlannerBoardMember_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "PlannerBoard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerBoardMember" ADD CONSTRAINT "PlannerBoardMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerBoardView" ADD CONSTRAINT "PlannerBoardView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerBoardView" ADD CONSTRAINT "PlannerBoardView_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "PlannerBoard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerList" ADD CONSTRAINT "PlannerList_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "PlannerBoard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerCard" ADD CONSTRAINT "PlannerCard_listId_fkey" FOREIGN KEY ("listId") REFERENCES "PlannerList"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerCard" ADD CONSTRAINT "PlannerCard_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PlannerCard" ADD CONSTRAINT "PlannerCard_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlannerInboxItem" ADD CONSTRAINT "PlannerInboxItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlannerInboxItem" ADD CONSTRAINT "PlannerInboxItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "PlannerBoard" ADD CONSTRAINT "PlannerBoard_visibility_check" CHECK ("visibility" IN ('private', 'shared'));
ALTER TABLE "PlannerBoard" ADD CONSTRAINT "PlannerBoard_title_check" CHECK (
    char_length(btrim("title")) > 0 AND char_length("title") <= 120
);
ALTER TABLE "PlannerList" ADD CONSTRAINT "PlannerList_title_check" CHECK (
    char_length(btrim("title")) > 0 AND char_length("title") <= 80
);
ALTER TABLE "PlannerCard" ADD CONSTRAINT "PlannerCard_title_check" CHECK (
    char_length(btrim("title")) > 0 AND char_length("title") <= 200
);
ALTER TABLE "PlannerCard" ADD CONSTRAINT "PlannerCard_headline_check" CHECK (
    "headline" IS NULL OR char_length("headline") <= 200
);
ALTER TABLE "PlannerCard" ADD CONSTRAINT "PlannerCard_shortDescription_check" CHECK (
    "shortDescription" IS NULL OR char_length("shortDescription") <= 100
);
ALTER TABLE "PlannerInboxItem" ADD CONSTRAINT "PlannerInboxItem_title_check" CHECK (
    char_length(btrim("title")) > 0 AND char_length("title") <= 200
);
ALTER TABLE "PlannerInboxItem" ADD CONSTRAINT "PlannerInboxItem_headline_check" CHECK (
    "headline" IS NULL OR char_length("headline") <= 200
);
ALTER TABLE "PlannerInboxItem" ADD CONSTRAINT "PlannerInboxItem_shortDescription_check" CHECK (
    "shortDescription" IS NULL OR char_length("shortDescription") <= 100
);

-- The app role is not the table owner. Grant it the same DML the other tables have.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_staging_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerBoard" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerBoardMember" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerBoardView" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerList" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerCard" TO ulixdesk_staging_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerInboxItem" TO ulixdesk_staging_app;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ulixdesk_production_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerBoard" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerBoardMember" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerBoardView" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerList" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerCard" TO ulixdesk_production_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PlannerInboxItem" TO ulixdesk_production_app;
  END IF;
END
$$;
