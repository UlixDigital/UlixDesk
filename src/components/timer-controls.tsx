"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useActionState } from "react";
import {
  startTimerAction,
  stopTimerAction,
  type TimerActionState,
} from "@/app/timesheets/actions";
import { ClockIcon } from "@/components/icons";
import { TodoPicker } from "@/components/todo-picker";
import type { PickerTodo } from "@/lib/todos";
import { useSharedNow } from "@/components/shared-now";
import { addStoppedDraft, useStoppedDrafts } from "@/components/stopped-timer-drafts";
import { StoppedTimerPanel } from "@/components/stopped-timer-panel";
import { submitWithoutFormReset } from "@/components/submit-without-form-reset";
import { cn } from "@/lib/cn";
import { MAX_ENTRY_MS, timeCopy } from "@/lib/time-copy";
import { formatElapsed } from "@/lib/timesheet";
import { ui } from "@/lib/ui";

export const TIMER_PROJECT_KEY = "ulixdesk-timer-project";

const idleTimerState: TimerActionState = { error: null, warnings: [] };

type TimerSnapshot = {
  id: string;
  projectName: string;
  clientName: string | null;
  todoTitle: string | null;
  startedAt: string;
};

export function TimerControls({
  projects,
  todos = [],
  timer,
  serverNow,
  canManage = true,
  userId = "",
  hideIdle = false,
  frameClass,
}: {
  projects: Array<{ id: string; name: string; clientName: string | null }>;
  todos?: PickerTodo[];
  timer: TimerSnapshot | null;
  serverNow: number;
  canManage?: boolean;
  userId?: string;
  /** Hides the idle Start bar. A running or just-stopped timer still shows. */
  hideIdle?: boolean;
  frameClass?: string;
}) {
  const [startState, startAction, startPending] = useActionState(
    startTimerAction,
    idleTimerState,
  );
  // Only used when Stop is pressed before hydration.
  const [, stopFallbackAction] = useActionState(stopTimerAction, idleTimerState);
  const [stopping, setStopping] = useState<(TimerSnapshot & { elapsedMs: number }) | null>(null);
  const [stoppedIds, setStoppedIds] = useState<string[]>([]);
  const [stopOutcome, setStopOutcome] = useState<TimerActionState>(idleTimerState);
  const [dismissedStartState, setDismissedStartState] = useState<TimerActionState | null>(null);
  const [saved, setSaved] = useState<{ projectName: string; durationMs: number } | null>(null);
  const stopInFlight = useRef(false);
  const drafts = useStoppedDrafts(userId);
  const now = useSharedNow(serverNow);
  const [projectId, setProjectId] = useState("");
  const [todoId, setTodoId] = useState("");
  const [rememberedProjectId, setRememberedProjectId] = useState("");
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;

  useEffect(() => {
    const remembered = projectIdRef.current || readTimerProject();
    const stillActive = Boolean(
      remembered && projects.some((project) => project.id === remembered),
    );
    if (stillActive) {
      setProjectId(remembered);
      setRememberedProjectId(remembered);
      return;
    }
    if (remembered) {
      setRememberedProjectId(remembered);
      // Show the notice for this page view, then forget the id so a reload
      // does not repeat it.
      writeTimerProject("");
    }
    setProjectId("");
  }, [projects]);

  useEffect(() => {
    if (projectId) writeTimerProject(projectId);
  }, [projectId]);

  const projectNotice =
    rememberedProjectId &&
    !projectId &&
    !projects.some((project) => project.id === rememberedProjectId)
      ? timeCopy.timerProjectGone
      : null;

  const running =
    timer && !stoppedIds.includes(timer.id) && !drafts.some((draft) => draft.entryId === timer.id)
      ? timer
      : null;
  const shown = stopping ?? running;
  const elapsed = stopping
    ? stopping.elapsedMs
    : running
      ? now - new Date(running.startedAt).getTime()
      : 0;
  const overLong = Boolean(shown && elapsed > MAX_ENTRY_MS);
  const startError = startState === dismissedStartState ? null : startState.error;
  const warnings = running ? (startState.warnings ?? []) : stopOutcome.warnings;

  async function stop(target: TimerSnapshot) {
    if (stopInFlight.current) return;
    stopInFlight.current = true;
    setStopping({ ...target, elapsedMs: Date.now() - new Date(target.startedAt).getTime() });
    setStopOutcome(idleTimerState);
    setDismissedStartState(startState);
    setSaved(null);
    const formData = new FormData();
    formData.set("entryId", target.id);
    let result: TimerActionState;
    try {
      result = (await stopTimerAction(idleTimerState, formData)) ?? {
        error: timeCopy.stopUnreachable,
        warnings: [],
      };
    } catch {
      result = { error: timeCopy.stopUnreachable, warnings: [] };
    }
    if (result.stopped) {
      addStoppedDraft(userId, result.stopped);
      setStoppedIds((ids) => [...ids, target.id]);
    }
    setStopOutcome(result);
    setStopping(null);
    stopInFlight.current = false;
  }

  if (hideIdle && !shown && drafts.length === 0 && !saved && !stopOutcome.error) return null;

  return (
    <header
      aria-label="Timer"
      className="sticky top-0 z-20 max-h-screen overflow-y-auto border-b border-slate-200 bg-sidebar/95 backdrop-blur"
    >
      <div className={cn(frameClass, "space-y-3 px-4 py-3 sm:px-6")}>
        {shown ? (
          <form
            action={stopFallbackAction}
            onSubmit={(event) => {
              event.preventDefault();
              void stop(shown);
            }}
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <input type="hidden" name="entryId" value={shown.id} readOnly />
            <TimerIdentity
              title={shown.projectName}
              detail={[shown.todoTitle, shown.clientName].filter(Boolean).join(" · ") || null}
            />
            <p className="font-mono text-lg font-semibold tracking-tight text-ink tabular-nums">
              <span className="sr-only">Elapsed time </span>
              {formatElapsed(elapsed)}
            </p>
            {stopping ? (
              <p role="status" className="text-sm font-medium text-amber-800">
                {timeCopy.stoppingStatus}
              </p>
            ) : null}
            <div className="sm:ml-auto">
              <StopButton pending={Boolean(stopping)} />
            </div>
          </form>
        ) : null}
        {drafts.map((draft) => (
          <StoppedTimerPanel
            key={draft.entryId}
            userId={userId}
            stopped={draft}
            onSaved={(entry) => {
              setSaved(entry);
              setStopOutcome(idleTimerState);
            }}
          />
        ))}
        {!shown && drafts.length === 0 ? (
          <>
            {saved ? (
              <p role="status" className="text-sm font-medium text-ink">
                {timeCopy.timerEntrySaved}: {formatElapsed(saved.durationMs)} on {saved.projectName}.{" "}
                <Link href="/timesheets" className="font-semibold text-accent underline">
                  {timeCopy.viewTimesheet}
                </Link>
              </p>
            ) : null}
            {hideIdle ? null : projects.length === 0 ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <TimerIdentity title={timeCopy.timerIdle} detail={timeCopy.noProjects} />
                {canManage ? (
                  <Link href="/projects/new" className={ui.primaryButton}>
                    {timeCopy.addProject}
                  </Link>
                ) : null}
              </div>
            ) : (
              <IdleTimer
                projects={projects}
                action={startAction}
                pending={startPending}
                onStart={() => {
                  setSaved(null);
                  setStopOutcome(idleTimerState);
                }}
                projectId={projectId}
                notice={projectNotice}
                todos={todos}
                todoId={todoId}
                onTodoId={setTodoId}
                onProjectId={(next) => {
                  setProjectId(next);
                  setTodoId("");
                  setRememberedProjectId(next);
                  writeTimerProject(next);
                }}
              />
            )}
          </>
        ) : null}
        <TimerMessages
          error={stopOutcome.error ?? startError}
          warnings={warnings}
          overLong={overLong}
        />
      </div>
    </header>
  );
}

function TimerIdentity({
  title,
  detail,
}: {
  title: string;
  detail: string | null;
}) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-accent">
        <ClockIcon className="h-4 w-4" />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-ink">
          {title}
        </span>
        {detail ? (
          <span className="block truncate text-xs text-slate-500">{detail}</span>
        ) : null}
      </span>
    </div>
  );
}

function TimerMessages({
  error,
  warnings,
  overLong,
}: {
  error: string | null;
  warnings: string[];
  overLong: boolean;
}) {
  if (!error && warnings.length === 0 && !overLong) return null;
  return (
    <div className="space-y-2">
      {error ? (
        <p role="alert" className="text-sm text-rose-700">
          {error}
        </p>
      ) : null}
      {overLong ? (
        <p role="status" className="text-sm text-amber-800">
          {timeCopy.timerLong}
        </p>
      ) : null}
      {warnings.map((warning) => (
        <p key={warning} role="status" className="text-sm text-amber-800">
          {warning}
        </p>
      ))}
    </div>
  );
}

function IdleTimer({
  projects,
  todos,
  action,
  pending,
  onStart,
  projectId,
  todoId,
  notice,
  onProjectId,
  onTodoId,
}: {
  projects: Array<{ id: string; name: string; clientName: string | null }>;
  todos: PickerTodo[];
  action: (payload: FormData) => void;
  pending: boolean;
  onStart: () => void;
  projectId: string;
  todoId: string;
  notice: string | null;
  onProjectId: (projectId: string) => void;
  onTodoId: (todoId: string) => void;
}) {
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        onStart();
        submitWithoutFormReset(event, action);
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label htmlFor="timer-project" className="sr-only">
          Project
        </label>
        <select
          id="timer-project"
          name="projectId"
          value={projectId}
          onChange={(event) => onProjectId(event.target.value)}
          className={`${ui.select} sm:max-w-xs`}
        >
          <option value="">Project</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.clientName
                ? `${project.name} · ${project.clientName}`
                : project.name}
            </option>
          ))}
        </select>
        <p
          role={notice ? "status" : undefined}
          className={notice ? "text-sm text-amber-800" : "text-sm text-slate-600"}
        >
          {notice ?? (projectId ? timeCopy.timerIdle : timeCopy.chooseProject)}
        </p>
        <div className="sm:ml-auto">
          <StartButton disabled={!projectId} pending={pending} />
        </div>
      </div>
      {projectId ? (
        <TodoPicker
          idPrefix="timer"
          projectId={projectId}
          todos={todos}
          todoId={todoId}
          onTodoId={onTodoId}
        />
      ) : null}
    </form>
  );
}

function readTimerProject() {
  try {
    return window.sessionStorage.getItem(TIMER_PROJECT_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeTimerProject(projectId: string) {
  try {
    if (projectId) window.sessionStorage.setItem(TIMER_PROJECT_KEY, projectId);
    else window.sessionStorage.removeItem(TIMER_PROJECT_KEY);
  } catch {
    // The select still works for this page load when storage is blocked.
  }
}

/** The second click of a double click lands on whatever replaced the first target. */
function ignoreRepeatClick(event: MouseEvent<HTMLButtonElement>) {
  if (event.detail > 1) event.preventDefault();
}

function StartButton({ disabled, pending }: { disabled: boolean; pending: boolean }) {
  return (
    <button
      type="submit"
      className={ui.primaryButton}
      disabled={disabled || pending}
      onClick={ignoreRepeatClick}
    >
      {pending ? timeCopy.starting : timeCopy.start}
    </button>
  );
}

function StopButton({ pending }: { pending: boolean }) {
  return (
    <button type="submit" className={ui.dangerButton} disabled={pending} onClick={ignoreRepeatClick}>
      {pending ? timeCopy.stopping : timeCopy.stop}
    </button>
  );
}
