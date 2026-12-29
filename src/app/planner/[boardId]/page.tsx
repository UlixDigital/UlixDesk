import { notFound } from "next/navigation";
import { PlannerWorkspace } from "@/components/planner/planner-workspace";
import { loadPlannerBoardPage, serializeBoard, serializeInbox } from "@/app/planner/load";

export const dynamic = "force-dynamic";

export default async function PlannerBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ boardId: string }>;
  searchParams: Promise<{ gmail?: string; gmailSetup?: string }>;
}) {
  const { boardId } = await params;
  const query = await searchParams;
  const loaded = await loadPlannerBoardPage(boardId, query.gmailSetup);
  if (!loaded) notFound();
  return (
    <PlannerWorkspace
      userId={loaded.user.id}
      board={{
        ...loaded.board,
        lastViewedAt: loaded.board.lastViewedAt?.toISOString() ?? null,
      }}
      boards={loaded.boards.map(serializeBoard)}
      recent={loaded.recent.map(serializeBoard)}
      inbox={loaded.inbox.map(serializeInbox)}
      projects={loaded.projects}
      invitees={loaded.invitees}
      people={loaded.people}
      gmailConfigured={loaded.gmailConfigured}
      gmailAccounts={loaded.gmailAccounts}
      gmailNotice={query.gmail ?? null}
    />
  );
}
