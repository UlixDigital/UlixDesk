import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProjectBoardWorkspace } from "@/components/boards/project-board-workspace";
import { getBoardWorkspace, serializeBoardTask } from "@/lib/boards";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ projectId: string }>;
}): Promise<Metadata> {
  const { projectId } = await params;
  const workspace = await getBoardWorkspace(projectId);
  return { title: workspace ? workspace.project.name : "Project board" };
}

export default async function BoardProjectPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const user = await requireUser();
  if (!can(user, "useBoards")) notFound();
  const { projectId } = await params;
  const query = await searchParams;
  const workspace = await getBoardWorkspace(projectId);
  if (!workspace) notFound();
  const view = query.view === "board" || query.view === "backlog" ? query.view : "list";
  return (
    <ProjectBoardWorkspace
      userId={user.id}
      view={view}
      project={workspace.project}
      people={workspace.people}
      tasks={workspace.tasks.map(serializeBoardTask)}
    />
  );
}
