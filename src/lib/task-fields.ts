/** Project task detail fields shared by the server and the browser. */

export const TASK_SOURCES = ["PROJECT_BOARD", "PLANNER", "PROJECT_TODOS", "TIME_TRACKER", "API"] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

export const taskSourceLabels: Record<TaskSource, string> = {
  PROJECT_BOARD: "Project Board",
  PLANNER: "Planner",
  PROJECT_TODOS: "Project to-dos",
  TIME_TRACKER: "Time tracker",
  API: "API",
};

export function isTaskSource(value: string): value is TaskSource {
  return (TASK_SOURCES as readonly string[]).includes(value);
}

/** Older tasks have no recorded source. */
export function taskSourceLabel(source: string | null) {
  return source && isTaskSource(source) ? taskSourceLabels[source] : "Project task";
}

export function taskKey(id: string) {
  return `TASK-${id.slice(-6).toUpperCase()}`;
}

export function taskDetailHref(projectId: string, taskId: string) {
  return `/boards/${projectId}?task=${encodeURIComponent(taskId)}`;
}
