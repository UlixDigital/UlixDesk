import { notFound } from "next/navigation";
import { PlannerWorkspace } from "@/components/planner/planner-workspace";
import { loadPlannerBoardPage, serializeBoard } from "@/app/planner/load";

export const dynamic = "force-dynamic";

export default async function PlannerBoardPage({
  params,
}: {
  params: Promise<{ boardId: string }>;
}) {
  const { boardId } = await params;
  const loaded = await loadPlannerBoardPage(boardId);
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
      inbox={loaded.inbox}
      projects={loaded.projects}
      invitees={loaded.invitees}
    />
  );
}
