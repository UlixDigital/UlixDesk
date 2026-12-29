"use client";

import Link from "next/link";
import { useState } from "react";
import { createBoardTaskAction } from "@/app/boards/actions";
import { DeskRichTextEditor } from "@/components/desk/desk-rich-text";
import { boardCopy } from "@/lib/board-copy";
import { BOARD_PRIORITIES, boardPriorityMeta, type BoardPriority } from "@/lib/board-workflow";
import { plainTextToDeskHtml } from "@/lib/desk-html";
import type { PlannerProjectOption } from "@/lib/planner";

const fieldClass =
  "mt-1 block w-full rounded-lg border border-[var(--planner-card-border)] bg-[var(--planner-header-btn)] px-3 py-2 text-sm text-[var(--planner-text)]";
const secondaryBtn =
  "rounded-lg border border-[var(--planner-card-border)] bg-[var(--planner-header-btn)] px-3 py-1.5 text-sm font-medium text-[var(--planner-text)] hover:bg-[var(--planner-header-btn-hover)]";
const primaryBtn = "rounded-lg bg-[#0c66e4] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0055cc]";

export function CreateProjectTaskForm({
  projects,
  people,
  initialTitle = "",
  initialDescription = "",
  initialProjectId = "",
  onClose,
}: {
  projects: PlannerProjectOption[];
  people: Array<{ id: string; name: string }>;
  initialTitle?: string;
  initialDescription?: string;
  initialProjectId?: string;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [detailsHtml, setDetailsHtml] = useState(() => plainTextToDeskHtml(initialDescription));
  const [projectId, setProjectId] = useState(initialProjectId);
  const [priority, setPriority] = useState<BoardPriority>("MEDIUM");
  const [destination, setDestination] = useState<"board" | "backlog">("board");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  return (
    <div
      className="planner-canvas fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      data-testid="create-project-task-form"
    >
      <form
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--planner-card-border)] bg-[var(--planner-modal)] p-5 text-[var(--planner-text)] shadow-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          setSaving(true);
          void createBoardTaskAction({
            projectId,
            title,
            detailsHtml,
            priority,
            assigneeIds,
            inBacklog: destination === "backlog",
            boardStatus: "OPEN",
            fromPlanner: true,
          }).then((result) => {
            setSaving(false);
            if (result.error) {
              setError(result.error);
              return;
            }
            setError(null);
            setCreatedProjectId(result.projectId ?? projectId);
          });
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold">{boardCopy.createFromPlanner}</h2>
          <button type="button" className="text-sm text-[var(--planner-muted)]" onClick={onClose}>
            {boardCopy.close}
          </button>
        </div>
        {createdProjectId ? (
          <div className="mt-4" data-testid="create-project-task-success">
            <p className="text-sm">{boardCopy.createdNotice}</p>
            <Link href={`/boards/${createdProjectId}`} className={`${primaryBtn} mt-3 inline-flex`}>
              {boardCopy.openBoard}
            </Link>
          </div>
        ) : (
          <>
            <label className="mt-4 block text-sm font-medium">
              {boardCopy.projectLabel}
              <select
                className={fieldClass}
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                required
              >
                <option value="">{boardCopy.projectRequired}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-sm font-medium">
              {boardCopy.titleLabel}
              <input className={fieldClass} value={title} onChange={(event) => setTitle(event.target.value)} required />
            </label>
            <div className="mt-3">
              <p className="text-sm font-medium">{boardCopy.descriptionLabel}</p>
              <div className="mt-1">
                <DeskRichTextEditor
                  value={detailsHtml}
                  onChange={setDetailsHtml}
                  label={boardCopy.descriptionLabel}
                />
              </div>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                {boardCopy.priorityLabel}
                <select
                  className={fieldClass}
                  value={priority}
                  onChange={(event) => setPriority(event.target.value as BoardPriority)}
                >
                  {BOARD_PRIORITIES.map((value) => (
                    <option key={value} value={value}>
                      {boardPriorityMeta[value].label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium">
                {boardCopy.destinationLabel}
                <select
                  className={fieldClass}
                  value={destination}
                  onChange={(event) => setDestination(event.target.value as "board" | "backlog")}
                >
                  <option value="board">{boardCopy.destinationBoard}</option>
                  <option value="backlog">{boardCopy.destinationBacklog}</option>
                </select>
              </label>
            </div>
            <fieldset className="mt-3">
              <legend className="text-sm font-medium">{boardCopy.assigneesLabel}</legend>
              <div className="mt-2 grid max-h-32 gap-1 overflow-y-auto">
                {people.map((person) => (
                  <label key={person.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={assigneeIds.includes(person.id)}
                      onChange={(event) => {
                        setAssigneeIds((current) =>
                          event.target.checked ? [...current, person.id] : current.filter((id) => id !== person.id),
                        );
                      }}
                    />
                    {person.name}
                  </label>
                ))}
              </div>
            </fieldset>
            {error ? (
              <p className="mt-3 text-sm text-rose-400" role="alert">
                {error}
              </p>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" className={secondaryBtn} onClick={onClose}>
                {boardCopy.cancel}
              </button>
              <button type="submit" className={primaryBtn} disabled={saving}>
                {boardCopy.createTask}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
}
