"use server";

import { revalidatePath } from "next/cache";
import { forbidden, redirect } from "next/navigation";
import { gateMutation } from "@/lib/auth";
import { BudgetReachedError } from "@/lib/budgets";
import { isInvoicedTimeError } from "@/lib/invoice-lock";
import { can } from "@/lib/permissions";
import { timeCopy, timerFailureMessage, timerNoteFailureMessage } from "@/lib/time-copy";
import { TodoUnavailableError, todoIdForTime } from "@/lib/todos";
import {
  createManualEntry,
  deleteTimeEntry,
  getTimeEntry,
  projectSelectionError,
  durationMs,
  finishTimer,
  saveStoppedTimerNote,
  startTimer,
  updateManualEntry,
} from "@/lib/time-entries";
import { resolveCreateEntryOwner } from "@/lib/time-entry-owner";
import { timesheetsHref } from "@/lib/timesheet";
import {
  parseTimeEntryFormData,
  validateTimeEntryInput,
  type TimeEntryFormState,
} from "@/lib/time-validation";

export type StoppedTimer = {
  entryId: string;
  projectName: string;
  clientName: string | null;
  todoTitle: string | null;
  durationMs: number;
  note: string;
};

export type TimerActionState = {
  error: string | null;
  warnings: string[];
  stopped?: StoppedTimer;
};

export type TimerNoteResult = { ok: true; durationMs: number } | { ok: false; error: string };

function revalidateTimeViews(clientId: string | null) {
  revalidatePath("/timesheets", "layout");
  revalidatePath("/projects", "layout");
  revalidatePath("/clients", "layout");
  revalidatePath("/reports/manual-time-edits");
  if (clientId) revalidatePath(`/clients/${clientId}/edit`);
}

export async function saveTimeEntryAction(
  _previous: TimeEntryFormState,
  formData: FormData,
): Promise<TimeEntryFormState> {
  const values = parseTimeEntryFormData(formData);
  const gate = await gateMutation();
  if (!gate.ok) return { errors: { form: gate.error }, values };
  const now = new Date();
  const id = String(formData.get("id") ?? "");
  const scope = can(gate.user, "editAllTime") ? null : gate.user.id;
  const existing = id ? await getTimeEntry(id, scope) : null;
  const result = validateTimeEntryInput(
    values,
    now,
    existing?.endedAt ? { startedAt: existing.startedAt, endedAt: existing.endedAt } : undefined,
  );
  if (!result.ok) return { errors: result.errors, values: result.values };

  if (id && (!existing || !existing.endedAt)) {
    return { errors: { form: timeCopy.entryGone }, values };
  }

  const selection = await projectSelectionError(
    result.data.projectId,
    existing?.projectId ?? null,
  );
  if (selection === "missing") {
    return { errors: { projectId: timeCopy.projectMissing }, values };
  }
  if (selection === "archived") {
    return { errors: { projectId: timeCopy.projectInactive }, values };
  }

  let entryUserId = existing?.userId ?? gate.user.id;
  if (!existing) {
    const owner = await resolveCreateEntryOwner({
      actor: gate.user,
      requestedUserId: values.userId,
    });
    if (!owner.ok) {
      if (owner.status === 403) forbidden();
      return { errors: { form: owner.error }, values };
    }
    entryUserId = owner.userId;
  }

  const chosen = await todoIdForTime({
    actor: gate.user,
    projectId: result.data.projectId,
    todoId: result.data.todoId,
    draftTitle: String(formData.get("todoDraft") ?? ""),
    currentTodoId: existing?.todoId ?? null,
  });
  if (!chosen.ok) return { errors: { todoId: chosen.error }, values };

  let saved: { overlap: boolean; clientId: string | null; warnings: string[]; projectId: string };
  const change = { actorId: gate.user.id, source: "web" as const, changedAt: now };
  try {
    if (!existing) {
      const created = await createManualEntry(
        { ...result.data, todoId: chosen.todoId },
        now,
        entryUserId,
        change,
      );
      saved = {
        overlap: created.overlap,
        clientId: created.entry.project.client?.id ?? null,
        warnings: created.warnings,
        projectId: created.entry.projectId,
      };
    } else {
      const updated = await updateManualEntry(
        existing.id,
        { ...result.data, todoId: chosen.todoId },
        now,
        existing.userId ?? gate.user.id,
        change,
        gate.user.id,
      );
      if (!updated) return { errors: { form: timeCopy.entryGone }, values };
      saved = {
        overlap: updated.overlap,
        clientId: updated.entry.project.client?.id ?? null,
        warnings: [],
        projectId: updated.entry.projectId,
      };
    }
  } catch (error) {
    if (error instanceof BudgetReachedError) {
      return { errors: { form: timeCopy.budgetReached }, values };
    }
    if (isInvoicedTimeError(error)) {
      return { errors: { form: timeCopy.invoicedTime }, values };
    }
    if (error instanceof TodoUnavailableError) {
      return { errors: { todoId: timeCopy.todoUnavailable }, values };
    }
    console.error("Failed to save time entry", error);
    return { errors: { form: timeCopy.saveFailed }, values };
  }

  revalidateTimeViews(saved.clientId);
  const notice = saved.warnings.length
    ? saved.overlap
      ? "budget-overlap"
      : "budget"
    : saved.overlap
      ? "overlap"
      : null;
  redirect(
    timesheetsHref({
      date: result.data.date,
      user: entryUserId === gate.user.id ? "" : entryUserId,
      notice,
      alertProject: saved.warnings.length ? saved.projectId : null,
    }),
  );
}

export async function deleteTimeEntryAction(formData: FormData) {
  const gate = await gateMutation();
  if (!gate.ok) redirect("/timesheets");
  const id = String(formData.get("id") ?? "");
  const date = String(formData.get("date") ?? "");
  if (!id) return;
  const scope = can(gate.user, "editAllTime") ? null : gate.user.id;
  const requestedUser = String(formData.get("user") ?? "").trim();
  const returnUser =
    can(gate.user, "editAllTime") && requestedUser && requestedUser !== "all" && requestedUser !== gate.user.id
      ? requestedUser
      : "";
  const deleted = await deleteTimeEntry(id, scope, {
    actorId: gate.user.id,
    source: "web",
    changedAt: new Date(),
  });
  if (!deleted.ok) {
    if (deleted.reason === "running") {
      redirect(timesheetsHref({ date: date || undefined, user: returnUser, notice: "running" }));
    }
    if (deleted.reason === "invoiced") {
      redirect(timesheetsHref({ date: date || undefined, user: returnUser, notice: "invoiced" }));
    }
    return;
  }
  revalidateTimeViews(deleted.entry.project.client?.id ?? null);
  redirect(timesheetsHref({ date: date || undefined, user: returnUser }));
}

export async function startTimerAction(
  _previous: TimerActionState,
  formData: FormData,
): Promise<TimerActionState> {
  const gate = await gateMutation();
  if (!gate.ok) return { error: gate.error, warnings: [] };
  const now = new Date();
  const projectId = String(formData.get("projectId") ?? "");
  const chosen = await todoIdForTime({
    actor: gate.user,
    projectId,
    todoId: String(formData.get("todoId") ?? ""),
    draftTitle: String(formData.get("todoDraft") ?? ""),
  });
  if (!chosen.ok) return { error: chosen.error, warnings: [] };
  const result = await startTimer({
    projectId,
    note: "",
    now,
    userId: gate.user.id,
    actorId: gate.user.id,
    source: "web",
    todoId: chosen.todoId,
  });
  if (!result.ok) {
    // The header is behind the server. Refresh it so the running timer shows.
    if (result.code === "already-running") revalidateTimeViews(null);
    return { error: timerFailureMessage(result.code), warnings: [] };
  }
  revalidateTimeViews(result.timer.project.client?.id ?? null);
  return { error: null, warnings: result.warning ? [result.warning] : [] };
}

export async function stopTimerAction(
  _previous: TimerActionState,
  formData: FormData,
): Promise<TimerActionState> {
  const gate = await gateMutation();
  if (!gate.ok) return { error: gate.error, warnings: [] };
  const now = new Date();
  const result = await finishTimer(now, gate.user.id, {
    actorId: gate.user.id,
    source: "web",
    changedAt: now,
    entryId: String(formData.get("entryId") ?? "") || undefined,
  });
  if (!result.ok) {
    if (result.code === "not-running") revalidateTimeViews(null);
    return { error: timerFailureMessage(result.code), warnings: [] };
  }
  revalidateTimeViews(result.entry.project.client?.id ?? null);
  const warnings: string[] = [];
  if (result.capped) warnings.push(timeCopy.timerCapped);
  if (result.overlap) warnings.push(timeCopy.overlap);
  return {
    error: null,
    warnings,
    stopped: {
      entryId: result.entry.id,
      projectName: result.entry.project.name,
      clientName: result.entry.project.client?.name ?? null,
      todoTitle: result.entry.todo?.title ?? null,
      durationMs: durationMs(result.entry),
      note: result.entry.note ?? "",
    },
  };
}

export async function saveTimerNoteAction(formData: FormData): Promise<TimerNoteResult> {
  const gate = await gateMutation();
  if (!gate.ok) return { ok: false, error: gate.error };
  let result: Awaited<ReturnType<typeof saveStoppedTimerNote>>;
  try {
    result = await saveStoppedTimerNote({
      entryId: String(formData.get("entryId") ?? ""),
      userId: gate.user.id,
      note: String(formData.get("note") ?? ""),
      baseNote: String(formData.get("baseNote") ?? ""),
      now: new Date(),
      source: "web",
    });
  } catch (error) {
    console.error("Failed to save the timer note", error);
    return { ok: false, error: timeCopy.noteSaveFailed };
  }
  if (!result.ok) return { ok: false, error: timerNoteFailureMessage(result.code) };
  revalidateTimeViews(result.entry.project.client?.id ?? null);
  return { ok: true, durationMs: durationMs(result.entry) };
}
