import { headers } from "next/headers";
import { TimerControls } from "@/components/timer-controls";
import { getCurrentUser } from "@/lib/session";
import {
  getRunningTimer,
  listActiveProjectsForPicker,
} from "@/lib/time-entries";
import { listPickerTodos } from "@/lib/todos";
import { can } from "@/lib/permissions";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { hideIdleTimerOnOwnerDashboard } from "@/lib/timer-visibility";

export async function TimerBar({ frameClass = "mx-auto w-full max-w-5xl" }: { frameClass?: string }) {
  const user = await getCurrentUser();
  const pathname = (await headers()).get(REQUEST_PATH_HEADER) ?? "";
  const [projects, timer, todos] = await Promise.all([
    listActiveProjectsForPicker(),
    user ? getRunningTimer(user.id) : Promise.resolve(null),
    user ? listPickerTodos(user) : Promise.resolve([]),
  ]);

  return (
    <TimerControls
      userId={user?.id ?? ""}
      frameClass={frameClass}
      // The owner's dashboard has no project dropdown, so the idle Start bar
      // cannot start anything. A running or just-stopped timer stays.
      hideIdle={hideIdleTimerOnOwnerDashboard(user?.role, pathname)}
      projects={projects.map((project) => ({
        id: project.id,
        name: project.name,
        clientName: project.clientName,
      }))}
      todos={todos}
      timer={
        timer
          ? {
              id: timer.id,
              projectName: timer.project.name,
              clientName: timer.project.client?.name ?? null,
              todoTitle: timer.todo?.title ?? null,
              startedAt: timer.startedAt.toISOString(),
            }
          : null
      }
      serverNow={Date.now()}
      canManage={user ? can(user, "manageProjects") : false}
    />
  );
}
