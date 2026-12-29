"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  archiveBoardTaskAction,
  createBoardTaskAction,
  moveBoardTaskAction,
  updateBoardTaskAction,
} from "@/app/boards/actions";
import { assigneeInitials, BoardPriorityBadge, BoardStatusBadge } from "@/components/boards/board-badges";
import { boardCopy } from "@/lib/board-copy";
import {
  BOARD_EXTRA_COLUMNS,
  BOARD_PRIMARY_COLUMNS,
  BOARD_PRIORITIES,
  BOARD_STATUSES,
  boardPriorityMeta,
  boardStatusMeta,
  isTerminalBoardStatus,
  sortBoardListTasks,
  type BoardPriority,
  type BoardStatus,
} from "@/lib/board-workflow";
import { cn } from "@/lib/cn";

import { formatTrackedDuration } from "@/lib/timesheet";
import { ui } from "@/lib/ui";

export type BoardTaskView = {
  id: string;
  projectId: string;
  title: string;
  description: string | null;
  status: "open" | "done";
  boardStatus: BoardStatus;
  inBacklog: boolean;
  priority: BoardPriority;
  archivedAt: string | null;
  createdById: string;
  assignees: Array<{ id: string; name: string }>;
  trackedMs: number;
  createdAt: string;
  updatedAt: string;
};

type ViewName = "list" | "board" | "backlog";

type Draft = {
  title: string;
  description: string;
  boardStatus: BoardStatus;
  priority: BoardPriority;
  assigneeIds: string[];
  inBacklog: boolean;
};

const emptyDraft = (inBacklog: boolean, userId: string): Draft => ({
  title: "",
  description: "",
  boardStatus: "OPEN",
  priority: "MEDIUM",
  assigneeIds: [userId],
  inBacklog,
});

export function ProjectBoardWorkspace({
  userId,
  view,
  project,
  people,
  tasks,
}: {
  userId: string;
  view: ViewName;
  project: { id: string; name: string; clientName: string | null };
  people: Array<{ id: string; name: string }>;
  tasks: BoardTaskView[];
}) {
  const [mine, setMine] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [showExtra, setShowExtra] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<BoardTaskView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visible = useMemo(() => {
    return sortBoardListTasks(
      tasks.filter((task) => {
        if (mine && !task.assignees.some((person) => person.id === userId)) return false;
        if (statusFilter && task.boardStatus !== statusFilter) return false;
        if (priorityFilter && task.priority !== priorityFilter) return false;
        return true;
      }),
    );
  }, [tasks, mine, userId, statusFilter, priorityFilter]);

  const boardTasks = visible.filter((task) => !task.inBacklog);
  const backlogTasks = visible.filter((task) => task.inBacklog);
  const backlogCount = tasks.filter((task) => task.inBacklog).length;

  async function run(action: () => Promise<{ error: string | null }>) {
    const result = await action();
    if (result.error) {
      setError(result.error);
      return false;
    }
    setError(null);
    return true;
  }

  return (
    <div data-testid="project-board-workspace">
      <p className="text-sm text-slate-500">
        <Link href="/boards" className="hover:text-accent">
          {boardCopy.title}
        </Link>
      </p>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{project.name}</h1>
          {project.clientName ? (
            <span className="mt-2 inline-flex rounded-full bg-primary-50 px-2 py-0.5 text-xs font-medium text-accent">
              {project.clientName}
            </span>
          ) : null}
        </div>
        <button type="button" className={ui.primaryButton} onClick={() => setCreating(true)}>
          + {boardCopy.createTask}
        </button>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <ViewTab href={`/boards/${project.id}`} current={view === "list"} label={boardCopy.listTab} />
        <ViewTab href={`/boards/${project.id}?view=board`} current={view === "board"} label={boardCopy.boardTab} />
        <ViewTab
          href={`/boards/${project.id}?view=backlog`}
          current={view === "backlog"}
          label={boardCopy.backlogTab}
          count={backlogCount}
        />
        <label className="ml-auto flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} />
          {boardCopy.myTasks}
        </label>
        <select
          aria-label={boardCopy.statusFilter}
          className={cn(ui.select, "w-auto min-w-40")}
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="">{boardCopy.allStatuses}</option>
          {BOARD_STATUSES.map((status) => (
            <option key={status} value={status}>
              {boardStatusMeta[status].label}
            </option>
          ))}
        </select>
        <select
          aria-label={boardCopy.priorityFilter}
          className={cn(ui.select, "w-auto min-w-36")}
          value={priorityFilter}
          onChange={(event) => setPriorityFilter(event.target.value)}
        >
          <option value="">{boardCopy.allPriorities}</option>
          {BOARD_PRIORITIES.map((priority) => (
            <option key={priority} value={priority}>
              {boardPriorityMeta[priority].label}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <p className="mt-4 rounded-lg bg-rose-700 px-3 py-2 text-sm text-white" role="alert">
          {error}
        </p>
      ) : null}

      {view === "list" ? (
        <ListView
          tasks={boardTasks}
          onOpen={setEditing}
          onStatus={async (task, boardStatus) => {
            await run(() => updateBoardTaskAction({ id: task.id, boardStatus }));
          }}
        />
      ) : null}
      {view === "board" ? (
        <KanbanView
          tasks={boardTasks}
          showExtra={showExtra}
          onToggleExtra={() => setShowExtra((value) => !value)}
          onOpen={setEditing}
          onStatus={async (task, boardStatus) => {
            await run(() => updateBoardTaskAction({ id: task.id, boardStatus }));
          }}
        />
      ) : null}
      {view === "backlog" ? (
        <BacklogView
          tasks={backlogTasks}
          onOpen={setEditing}
          onMove={async (task) => {
            await run(() => moveBoardTaskAction(task.id, "board"));
          }}
        />
      ) : null}

      {creating ? (
        <TaskModal
          title={boardCopy.createTitle}
          people={people}
          draft={emptyDraft(view === "backlog", userId)}
          onClose={() => setCreating(false)}
          onSave={async (draft) => {
            const ok = await run(() =>
              createBoardTaskAction({
                projectId: project.id,
                title: draft.title,
                description: draft.description,
                boardStatus: draft.inBacklog ? "OPEN" : draft.boardStatus,
                priority: draft.priority,
                assigneeIds: draft.assigneeIds,
                inBacklog: draft.inBacklog,
              }),
            );
            if (ok) setCreating(false);
          }}
        />
      ) : null}

      {editing ? (
        <TaskModal
          title={editing.title}
          people={people}
          draft={{
            title: editing.title,
            description: editing.description ?? "",
            boardStatus: editing.boardStatus,
            priority: editing.priority,
            assigneeIds: editing.assignees.map((person) => person.id),
            inBacklog: editing.inBacklog,
          }}
          task={editing}
          onClose={() => setEditing(null)}
          onSave={async (draft) => {
            const ok = await run(() =>
              updateBoardTaskAction({
                id: editing.id,
                title: draft.title,
                description: draft.description,
                boardStatus: draft.boardStatus,
                priority: draft.priority,
                assigneeIds: draft.assigneeIds,
                inBacklog: draft.inBacklog,
              }),
            );
            if (ok) setEditing(null);
          }}
          onMove={async (destination) => {
            const ok = await run(() => moveBoardTaskAction(editing.id, destination));
            if (ok) setEditing(null);
          }}
          onArchive={async () => {
            const ok = await run(() => archiveBoardTaskAction(editing.id));
            if (ok) setEditing(null);
          }}
        />
      ) : null}
    </div>
  );
}

function ViewTab({
  href,
  current,
  label,
  count,
}: {
  href: string;
  current: boolean;
  label: string;
  count?: number;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium",
        current ? "bg-primary-50 text-accent" : "text-slate-600 hover:bg-primary-50 hover:text-accent",
      )}
    >
      {label}
      {typeof count === "number" ? (
        <span className="rounded-full bg-surface px-1.5 text-xs ring-1 ring-slate-300">{count}</span>
      ) : null}
    </Link>
  );
}

function ListView({
  tasks,
  onOpen,
  onStatus,
}: {
  tasks: BoardTaskView[];
  onOpen: (task: BoardTaskView) => void;
  onStatus: (task: BoardTaskView, status: BoardStatus) => Promise<void>;
}) {
  if (tasks.length === 0) {
    return <p className="mt-6 text-sm text-slate-600">{boardCopy.emptyList}</p>;
  }
  return (
    <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200 bg-surface" data-testid="board-list-view">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-4 py-2 font-medium">{boardCopy.taskColumn}</th>
            <th className="px-4 py-2 font-medium">{boardCopy.statusLabel}</th>
            <th className="px-4 py-2 font-medium">{boardCopy.priorityLabel}</th>
            <th className="px-4 py-2 font-medium">{boardCopy.assigneesLabel}</th>
            <th className="px-4 py-2 font-medium">{boardCopy.timeColumn}</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const done = isTerminalBoardStatus(task.boardStatus);
            return (
              <tr
                key={task.id}
                data-testid={`board-task-${task.id}`}
                data-terminal={done ? "true" : "false"}
                className={cn("border-b border-slate-200 last:border-0", done && "opacity-70")}
              >
                <td className="px-4 py-2">
                  <button
                    type="button"
                    className={cn("text-left font-medium text-ink hover:text-accent", done && "line-through")}
                    onClick={() => onOpen(task)}
                  >
                    {task.title}
                  </button>
                  {task.description ? (
                    <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">{task.description}</p>
                  ) : null}
                </td>
                <td className="px-4 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <BoardStatusBadge status={task.boardStatus} />
                    <label className="sr-only" htmlFor={`status-${task.id}`}>
                      {boardCopy.statusLabel}
                    </label>
                    <select
                      id={`status-${task.id}`}
                      className={cn(ui.select, "w-auto min-w-36 py-1")}
                      value={task.boardStatus}
                      onChange={(event) => void onStatus(task, event.target.value as BoardStatus)}
                    >
                      {BOARD_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {boardStatusMeta[status].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </td>
                <td className="px-4 py-2">
                  <BoardPriorityBadge priority={task.priority} />
                </td>
                <td className="px-4 py-2">
                  <AssigneeStack people={task.assignees} />
                </td>
                <td className="px-4 py-2 text-slate-600">{formatTrackedDuration(task.trackedMs)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function KanbanView({
  tasks,
  showExtra,
  onToggleExtra,
  onOpen,
  onStatus,
}: {
  tasks: BoardTaskView[];
  showExtra: boolean;
  onToggleExtra: () => void;
  onOpen: (task: BoardTaskView) => void;
  onStatus: (task: BoardTaskView, status: BoardStatus) => Promise<void>;
}) {
  const extraTasks = tasks.filter((task) => (BOARD_EXTRA_COLUMNS as readonly string[]).includes(task.boardStatus));
  const columns: Array<{ id: string; label: string; statuses: readonly BoardStatus[] }> = [
    ...BOARD_PRIMARY_COLUMNS.map((status) => ({
      id: status,
      label: boardStatusMeta[status].label,
      statuses: [status] as const,
    })),
    ...(showExtra
      ? BOARD_EXTRA_COLUMNS.map((status) => ({
          id: status,
          label: boardStatusMeta[status].label,
          statuses: [status] as const,
        }))
      : extraTasks.length
        ? [{ id: "OTHER", label: boardCopy.otherColumn, statuses: BOARD_EXTRA_COLUMNS }]
        : []),
  ];

  return (
    <div className="mt-4" data-testid="board-kanban-view">
      <button type="button" className={ui.secondaryButton} onClick={onToggleExtra}>
        {boardCopy.moreStatuses}
      </button>
      <div className="mt-3 flex gap-3 overflow-x-auto pb-3">
        {columns.map((column) => {
          const cards = tasks.filter((task) => column.statuses.includes(task.boardStatus));
          return (
            <section
              key={column.id}
              data-testid={`kanban-column-${column.id}`}
              className="flex w-72 shrink-0 flex-col rounded-xl border border-slate-200 bg-surface p-3"
            >
              <h2 className="text-sm font-semibold text-ink">
                {column.label} <span className="text-slate-500">{cards.length}</span>
              </h2>
              <div className="mt-3 flex flex-col gap-2">
                {cards.length === 0 ? <p className="text-xs text-slate-500">{boardCopy.emptyBoard}</p> : null}
                {cards.map((task) => (
                  <article
                    key={task.id}
                    className="rounded-lg border border-slate-200 bg-page p-3"
                    data-testid={`kanban-card-${task.id}`}
                  >
                    <button type="button" className="text-left text-sm font-medium text-ink hover:text-accent" onClick={() => onOpen(task)}>
                      {task.title}
                    </button>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <BoardPriorityBadge priority={task.priority} />
                      <AssigneeStack people={task.assignees} />
                      <span className="text-xs text-slate-500">{formatTrackedDuration(task.trackedMs)}</span>
                    </div>
                    <select
                      aria-label={`${boardCopy.statusLabel} ${task.title}`}
                      className={`${ui.select} mt-2`}
                      value={task.boardStatus}
                      onChange={(event) => void onStatus(task, event.target.value as BoardStatus)}
                    >
                      {BOARD_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {boardStatusMeta[status].label}
                        </option>
                      ))}
                    </select>
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function BacklogView({
  tasks,
  onOpen,
  onMove,
}: {
  tasks: BoardTaskView[];
  onOpen: (task: BoardTaskView) => void;
  onMove: (task: BoardTaskView) => Promise<void>;
}) {
  if (tasks.length === 0) {
    return <p className="mt-6 text-sm text-slate-600">{boardCopy.emptyBacklog}</p>;
  }
  return (
    <ul className="mt-4 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-surface" data-testid="board-backlog-view">
      {tasks.map((task) => (
        <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <button type="button" className="text-left font-medium text-ink hover:text-accent" onClick={() => onOpen(task)}>
            {task.title}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <BoardPriorityBadge priority={task.priority} />
            <BoardStatusBadge status={task.boardStatus} />
            <button type="button" className={ui.secondaryButton} onClick={() => void onMove(task)}>
              {boardCopy.moveToBoard}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function AssigneeStack({ people }: { people: Array<{ id: string; name: string }> }) {
  if (people.length === 0) return <span className="text-xs text-slate-500">{boardCopy.unassigned}</span>;
  return (
    <span className="flex items-center gap-1">
      {people.map((person) => (
        <span
          key={person.id}
          title={person.name}
          className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary-50 text-[10px] font-semibold text-accent"
        >
          {assigneeInitials(person.name)}
        </span>
      ))}
    </span>
  );
}

function TaskModal({
  title,
  people,
  draft: initial,
  task,
  onClose,
  onSave,
  onMove,
  onArchive,
}: {
  title: string;
  people: Array<{ id: string; name: string }>;
  draft: Draft;
  task?: BoardTaskView;
  onClose: () => void;
  onSave: (draft: Draft) => Promise<void>;
  onMove?: (destination: "board" | "backlog") => Promise<void>;
  onArchive?: () => Promise<void>;
}) {
  const [draft, setDraft] = useState(initial);
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/50 p-4" data-testid="board-task-modal">
      <form
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-surface p-5 shadow-xl"
        onSubmit={(event) => {
          event.preventDefault();
          void onSave(draft);
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">{title}</h2>
          <button type="button" className="text-sm text-slate-500" onClick={onClose}>
            {boardCopy.close}
          </button>
        </div>
        <label className="mt-4 block text-sm font-medium text-ink">
          {boardCopy.titleLabel}
          <input
            className={`${ui.input} mt-1`}
            value={draft.title}
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            required
          />
        </label>
        <label className="mt-3 block text-sm font-medium text-ink">
          {boardCopy.descriptionLabel}
          <textarea
            className={`${ui.input} mt-1 min-h-24`}
            value={draft.description}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          />
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium text-ink">
            {boardCopy.statusLabel}
            <select
              className={`${ui.select} mt-1`}
              value={draft.boardStatus}
              onChange={(event) => setDraft({ ...draft, boardStatus: event.target.value as BoardStatus })}
            >
              {BOARD_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {boardStatusMeta[status].label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium text-ink">
            {boardCopy.priorityLabel}
            <select
              className={`${ui.select} mt-1`}
              value={draft.priority}
              onChange={(event) => setDraft({ ...draft, priority: event.target.value as BoardPriority })}
            >
              {BOARD_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {boardPriorityMeta[priority].label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset className="mt-3">
          <legend className="text-sm font-medium text-ink">{boardCopy.assigneesLabel}</legend>
          <div className="mt-2 grid max-h-32 gap-1 overflow-y-auto">
            {people.map((person) => (
              <label key={person.id} className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={draft.assigneeIds.includes(person.id)}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...draft.assigneeIds, person.id]
                      : draft.assigneeIds.filter((id) => id !== person.id);
                    setDraft({ ...draft, assigneeIds: next });
                  }}
                />
                {person.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-3 flex items-center gap-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={draft.inBacklog}
            onChange={(event) => setDraft({ ...draft, inBacklog: event.target.checked })}
          />
          {boardCopy.destinationBacklog}
        </label>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {task && onMove ? (
              <button
                type="button"
                className={ui.secondaryButton}
                onClick={() => void onMove(task.inBacklog ? "board" : "backlog")}
              >
                {task.inBacklog ? boardCopy.moveToBoard : boardCopy.sendToBacklog}
              </button>
            ) : null}
            {task && onArchive ? (
              <button type="button" className={ui.quietDangerButton} onClick={() => void onArchive()}>
                Archive
              </button>
            ) : null}
          </div>
          <button type="submit" className={ui.primaryButton}>
            {boardCopy.saveTask}
          </button>
        </div>
      </form>
    </div>
  );
}
