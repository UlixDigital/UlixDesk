"use client";

import { useRef, useState, type FormEvent } from "react";
import { saveTimerNoteAction, type TimerNoteResult } from "@/app/timesheets/actions";
import {
  removeStoppedDraft,
  setStoppedDraftNote,
  type StoppedDraft,
} from "@/components/stopped-timer-drafts";
import { cn } from "@/lib/cn";
import { NOTE_MAX, timeCopy } from "@/lib/time-copy";
import { formatElapsed } from "@/lib/timesheet";
import { ui } from "@/lib/ui";

export function StoppedTimerPanel({
  userId,
  stopped,
  onSaved,
}: {
  userId: string;
  stopped: StoppedDraft;
  onSaved: (saved: { projectName: string; durationMs: number }) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const noteId = `stopped-note-${stopped.entryId}`;
  const detail = [stopped.todoTitle, stopped.clientName].filter(Boolean).join(" · ");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    const formData = new FormData(event.currentTarget);
    let result: TimerNoteResult | undefined;
    try {
      result = await saveTimerNoteAction(formData);
    } catch {
      result = undefined;
    }
    inFlight.current = false;
    setSaving(false);
    if (!result?.ok) {
      setError(result?.error ?? timeCopy.noteSaveFailed);
      return;
    }
    removeStoppedDraft(userId, stopped.entryId);
    onSaved({ projectName: stopped.projectName, durationMs: result.durationMs });
  }

  return (
    <section aria-label="Stopped timer">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p role="status" className="text-sm font-semibold text-ink">
          {timeCopy.timerStoppedTitle}
        </p>
        <p className="font-mono text-lg font-semibold tracking-tight text-ink tabular-nums">
          <span className="sr-only">Saved time </span>
          {formatElapsed(stopped.durationMs)}
        </p>
        <p className="min-w-0 truncate text-sm text-slate-600">
          {stopped.projectName}
          {detail ? ` · ${detail}` : ""}
        </p>
      </div>
      <form className="mt-2" onSubmit={save}>
        <input type="hidden" name="entryId" value={stopped.entryId} readOnly />
        <input type="hidden" name="baseNote" value={stopped.note} readOnly />
        <label htmlFor={noteId} className="text-xs font-medium text-slate-500">
          {timeCopy.stoppedNoteLabel}
        </label>
        <textarea
          id={noteId}
          name="note"
          rows={2}
          maxLength={NOTE_MAX}
          placeholder={timeCopy.stoppedNotePlaceholder}
          value={stopped.draft}
          readOnly={saving}
          onChange={(event) => setStoppedDraftNote(userId, stopped.entryId, event.target.value)}
          className={cn(ui.input, "mt-1 resize-y")}
        />
        {error ? (
          <p role="alert" className="mt-2 text-sm text-rose-700">
            {error}
          </p>
        ) : null}
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="submit" className={ui.primaryButton} disabled={saving}>
            {saving ? timeCopy.saving : timeCopy.saveAndExit}
          </button>
          {error ? (
            <button
              type="button"
              className={ui.secondaryButton}
              disabled={saving}
              onClick={() => removeStoppedDraft(userId, stopped.entryId)}
            >
              {timeCopy.discardNote}
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
