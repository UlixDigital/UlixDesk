import { redirect } from "next/navigation";
import { PlannerWorkspace } from "@/components/planner/planner-workspace";
import { loadPlannerGmailState, serializeBoard, serializeInbox } from "@/app/planner/load";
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
import { listActiveUsers } from "@/lib/users";

export const dynamic = "force-dynamic";

export default async function PlannerPage({
  searchParams,
}: {
  searchParams: Promise<{ gmail?: string; gmailSetup?: string }>;
}) {
  const user = await requireUser();
  if (!can(user, "usePlanner")) redirect("/clients");
  const params = await searchParams;
  const boardId = await defaultPlannerBoardId(user);
  if (boardId) {
    const next = new URLSearchParams();
    if (params.gmail) next.set("gmail", params.gmail);
    if (params.gmailSetup) next.set("gmailSetup", params.gmailSetup);
    const query = next.toString();
    redirect(query ? `/planner/${boardId}?${query}` : `/planner/${boardId}`);
  }
  const [boards, recent, inbox, projects, invitees, people, gmail] = await Promise.all([
    listPlannerBoards(user),
    listRecentPlannerBoards(user),
    listPlannerInbox(user),
    listPlannerProjects(),
    listPlannerInvitees(user),
    listActiveUsers(),
    loadPlannerGmailState(user, params.gmailSetup),
  ]);
  return (
    <PlannerWorkspace
      userId={user.id}
      board={null}
      boards={boards.map(serializeBoard)}
      recent={recent.map(serializeBoard)}
      inbox={inbox.map(serializeInbox)}
      projects={projects}
      invitees={invitees}
      people={people.map((person) => ({ id: person.id, name: person.name }))}
      gmailConfigured={gmail.gmailConfigured}
      gmailAccounts={gmail.gmailAccounts}
      gmailNotice={params.gmail ?? null}
    />
  );
}
