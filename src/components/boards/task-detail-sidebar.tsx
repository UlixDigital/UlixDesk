"use client";

import Link from "next/link";
import { useState } from "react";
import type { updateTaskDetailAction } from "@/app/boards/actions";
import { BoardPriorityBadge, BoardStatusBadge } from "@/components/boards/board-badges";
import { DeskReporter } from "@/components/desk/desk-reporter";
import { boardCopy } from "@/lib/board-copy";
import {
  BOARD_PRIORITIES,
  BOARD_STATUSES,
  boardPriorityMeta,
  boardStatusMeta,
  type BoardPriority,
  type BoardStatus,
} from "@/lib/board-workflow";
import { taskCopy } from "@/lib/task-copy";
import type { TaskDetailOptions, TaskDetailView } from "@/lib/task-detail";
import { taskSourceLabel } from "@/lib/task-fields";
import { formatTrackedDuration } from "@/lib/timesheet";
import { ui } from "@/lib/ui";

export type TaskSidebarPatch = Parameters<typeof updateTaskDetailAction>[1];

type Save = (patch: TaskSidebarPatch, change?: Partial<TaskDetailView>) => Promise<boolean>;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-ink">{children}</dd>
    </div>
  );
}

export function TaskDetailSidebar({
  task,
  options,
  pending,
  error,
  onSave,
  onBacklog,
  onArchive,
}: {
  task: TaskDetailView;
  options: TaskDetailOptions;
  pending: boolean;
  error: string;
  onSave: Save;
  onBacklog: (inBacklog: boolean) => void;
  onArchive: () => Promise<void>;
}) {
  // Someone already assigned stays listed even if their account was deactivated.
  const assignable = [
    ...options.people,
    ...task.assignees.filter((person) => !options.people.some((other) => other.id === person.id)),
  ];

  return (
    <aside
      aria-label={taskCopy.sidebarLabel}
      data-testid="task-detail-sidebar"
      className="h-fit rounded-xl border border-slate-200 bg-surface p-4"
    >
      {error ? (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      ) : null}
      <dl className="space-y-4 text-sm">
        <Field label={taskCopy.assigneesLabel}>
          {task.assignees.length === 0 ? <p className="mb-1 text-slate-500">{boardCopy.unassigned}</p> : null}
          <div
            role="group"
            aria-label={taskCopy.assigneesLabel}
            className="grid max-h-32 gap-1 overflow-y-auto rounded-lg border border-slate-200 bg-page p-2"
          >
            {assignable.map((person) => {
              const checked = task.assignees.some((assignee) => assignee.id === person.id);
              return (
                <label key={person.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={pending}
                    onChange={(event) => {
                      const next = event.target.checked
                        ? [...task.assignees, { id: person.id, name: person.name }]
                        : task.assignees.filter((assignee) => assignee.id !== person.id);
                      void onSave({ assigneeIds: next.map((assignee) => assignee.id) }, { assignees: next });
                    }}
                  />
                  <span className="min-w-0 truncate">{person.name}</span>
                </label>
              );
            })}
          </div>
        </Field>

        <Field label={taskCopy.reporterLabel}>
          <ReporterField task={task} options={options} pending={pending} onSave={onSave} />
        </Field>

        <Field label={taskCopy.priorityLabel}>
          <div className="space-y-2">
            <BoardPriorityBadge priority={task.priority} />
            <select
              aria-label={taskCopy.priorityLabel}
              className={ui.select}
              value={task.priority}
              disabled={pending}
              onChange={(event) => {
                const priority = event.target.value as BoardPriority;
                void onSave({ priority }, { priority });
              }}
            >
              {BOARD_PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {boardPriorityMeta[value].label}
                </option>
              ))}
            </select>
          </div>
        </Field>

        <Field label={taskCopy.dueDateLabel}>
          <DueDateField key={task.dueDate ?? ""} dueDate={task.dueDate} pending={pending} onSave={onSave} />
        </Field>

        <Field label={taskCopy.statusLabel}>
          <div className="space-y-2">
            <BoardStatusBadge status={task.boardStatus} />
            <select
              aria-label={taskCopy.statusLabel}
              className={ui.select}
              value={task.boardStatus}
              disabled={pending}
              onChange={(event) => {
                const boardStatus = event.target.value as BoardStatus;
                void onSave({ boardStatus }, { boardStatus });
              }}
            >
              {BOARD_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {boardStatusMeta[value].label}
                </option>
              ))}
            </select>
          </div>
        </Field>

        <Field label={taskCopy.sourceLabel}>{taskSourceLabel(task.source)}</Field>

        <Field label={taskCopy.projectLabel}>
          <Link href={`/boards/${task.project.id}`} className="text-accent hover:underline">
            {task.project.name}
          </Link>
          {task.project.clientName ? (
            <p className="text-xs text-slate-500">
              {taskCopy.clientLabel}: {task.project.clientName}
            </p>
          ) : null}
        </Field>

        <Field label={taskCopy.backlogLabel}>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={task.inBacklog}
              disabled={pending}
              onChange={(event) => onBacklog(event.target.checked)}
            />
            <span>{taskCopy.backlogHint}</span>
          </label>
          {task.inBacklog ? (
            <p className="mt-1 text-xs text-slate-500">{taskCopy.backlogMoveHint}</p>
          ) : null}
        </Field>

        <Field label={taskCopy.timeLoggedLabel}>
          <span data-testid="task-time-logged">{formatTrackedDuration(task.trackedMs)}</span>
        </Field>

        <Field label={taskCopy.createdByLabel}>{task.createdByName}</Field>
        <Field label={taskCopy.createdLabel}>
          <time dateTime={task.createdAt} data-testid="task-created">
            {task.createdAtLabel}
          </time>
        </Field>
        <Field label={taskCopy.updatedLabel}>
          <time dateTime={task.updatedAt} data-testid="task-updated">
            {task.updatedAtLabel}
          </time>
        </Field>
      </dl>
      {task.canArchive ? (
        <button
          type="button"
          className={`${ui.quietDangerButton} mt-4`}
          disabled={pending}
          onClick={() => void onArchive()}
        >
          {taskCopy.archive}
        </button>
      ) : null}
    </aside>
  );
}

function DueDateField({ dueDate, pending, onSave }: { dueDate: string | null; pending: boolean; onSave: Save }) {
  const [draft, setDraft] = useState(dueDate ?? "");
  return (
    <input
      type="date"
      aria-label={taskCopy.dueDateLabel}
      className={ui.input}
      value={draft}
      disabled={pending}
      onChange={(event) => {
        const value = event.target.value;
        setDraft(value);
        // A typed year passes through 0002 and 0020, so wait for a full one.
        if (!value || Number(value.slice(0, 4)) >= 1900) void onSave({ dueDate: value || null }, { dueDate: value || null });
      }}
    />
  );
}

function ReporterField({
  task,
  options,
  pending,
  onSave,
}: {
  task: TaskDetailView;
  options: TaskDetailOptions;
  pending: boolean;
  onSave: Save;
}) {
  const [email, setEmail] = useState<string | null>(null);
  const saved = task.customer
    ? `customer:${task.customer.id}`
    : task.reporterEmail
      ? "email"
      : task.reporterId
        ? `user:${task.reporterId}`
        : "";
  const people = [...options.people];
  if (task.reporter && !people.some((person) => person.id === task.reporter?.id)) people.push(task.reporter);
  const customers = [...options.customers];
  if (task.customer && !customers.some((customer) => customer.id === task.customer?.id)) customers.push(task.customer);

  function choose(value: string) {
    if (value === "email") {
      setEmail(task.reporterEmail ?? "");
      return;
    }
    setEmail(null);
    const [kind, id] = value.split(":");
    if (kind === "customer") void onSave({ customerId: id });
    else void onSave({ reporterId: id ?? null });
  }

  return (
    <div className="space-y-2">
      <div data-testid="task-reporter">
        {task.customer ? (
          <DeskReporter reporterEmail={task.reporterEmail ?? ""} customer={task.customer} />
        ) : task.reporterEmail ? (
          <span className="break-all">{task.reporterEmail}</span>
        ) : task.reporter ? (
          <>
            <p className="font-medium">{task.reporter.name}</p>
            <p className="text-xs break-all text-slate-500">{task.reporter.email}</p>
          </>
        ) : (
          "—"
        )}
      </div>
      <select
        aria-label={taskCopy.reporterLabel}
        className={ui.select}
        value={email === null ? saved : "email"}
        disabled={pending}
        onChange={(event) => choose(event.target.value)}
      >
        <option value="">{taskCopy.reporterNone}</option>
        <optgroup label={taskCopy.reporterTeam}>
          {people.map((person) => (
            <option key={person.id} value={`user:${person.id}`}>
              {person.name}
            </option>
          ))}
        </optgroup>
        {customers.length ? (
          <optgroup label={taskCopy.reporterCustomers}>
            {customers.map((customer) => (
              <option key={customer.id} value={`customer:${customer.id}`}>
                {customer.name}
                {customer.company ? ` (${customer.company})` : ""}
              </option>
            ))}
          </optgroup>
        ) : null}
        <option value="email">{taskCopy.reporterManual}</option>
      </select>
      {email !== null ? (
        <form
          className="space-y-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await onSave({ reporterEmail: email })) setEmail(null);
          }}
        >
          <input
            type="email"
            aria-label={taskCopy.reporterEmailLabel}
            className={ui.input}
            value={email}
            required
            autoFocus
            onChange={(event) => setEmail(event.target.value)}
          />
          <button type="submit" className={ui.secondaryButton} disabled={pending}>
            {taskCopy.reporterSave}
          </button>
        </form>
      ) : null}
    </div>
  );
}
