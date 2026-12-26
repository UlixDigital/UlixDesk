import { redirect } from "next/navigation";
import { PlannerWorkspace } from "@/components/planner/planner-workspace";
import { serializeBoard } from "@/app/planner/load";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import {
  defaultPlannerBoardId,
  listPlannerBoards,
  listPlannerInbox,
  listPlannerInvitees,
  listPlannerProjects,
  listRecentPlannerBoards,
} from "@/lib/planner";

export const dynamic = "force-dynamic";

export default async function PlannerPage() {
  const user = await requireUser();
  if (!can(user, "usePlanner")) redirect("/clients");
  const boardId = await defaultPlannerBoardId(user);
  if (boardId) redirect(`/planner/${boardId}`);
  const [boards, recent, inbox, projects, invitees] = await Promise.all([
    listPlannerBoards(user),
    listRecentPlannerBoards(user),
    listPlannerInbox(user),
    listPlannerProjects(),
    listPlannerInvitees(user),
  ]);
  return (
    <PlannerWorkspace
      userId={user.id}
      board={null}
      boards={boards.map(serializeBoard)}
      recent={recent.map(serializeBoard)}
      inbox={inbox}
      projects={projects}
      invitees={invitees}
    />
  );
}
