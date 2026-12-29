import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ProjectBoardWorkspace } from "@/components/boards/project-board-workspace";
import { TaskDetailDialog } from "@/components/boards/task-detail-dialog";
import { getBoardWorkspace, serializeBoardTask } from "@/lib/boards";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { getTaskDetail, listTaskDetailOptions } from "@/lib/task-detail";
import { taskDetailHref } from "@/lib/task-fields";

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
  searchParams: Promise<{ view?: string; task?: string | string[] }>;
}) {
  const user = await requireUser();
  if (!can(user, "useBoards")) notFound();
  const { projectId } = await params;
  const query = await searchParams;
  const workspace = await getBoardWorkspace(projectId);
  if (!workspace) notFound();
  const view = query.view === "board" || query.view === "backlog" ? query.view : "list";
  const taskId = typeof query.task === "string" ? query.task : "";
  const [detail, options] = taskId
    ? await Promise.all([getTaskDetail(user, taskId), listTaskDetailOptions()])
    : [null, null];
  if (detail && detail.project.id !== projectId) redirect(taskDetailHref(detail.project.id, detail.id));
  return (
    <>
      <ProjectBoardWorkspace
        userId={user.id}
        view={view}
        project={workspace.project}
        people={workspace.people}
        tasks={workspace.tasks.map(serializeBoardTask)}
      />
      {options ? (
        <TaskDetailDialog
          detail={detail}
          options={options}
          closeHref={view === "list" ? `/boards/${projectId}` : `/boards/${projectId}?view=${view}`}
        />
      ) : null}
    </>
  );
}
