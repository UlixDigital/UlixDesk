"use client";

import { PLANNER_SHORT_DESCRIPTION_MAX, plannerCopy } from "@/lib/planner-copy";
import type { PlannerProjectOption } from "@/lib/planner";

const fieldClass =
  "block w-full rounded-lg border border-[var(--planner-field-border)] bg-[var(--planner-field)] px-3 py-2 text-sm text-[var(--planner-text)] placeholder:text-[var(--planner-muted)] focus:border-[var(--planner-accent)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--planner-accent)_30%,transparent)]";

const selectClass =
  "block w-full appearance-none rounded-lg border border-[var(--planner-field-border)] bg-[var(--planner-field)] py-2 pl-3 pr-9 text-sm text-[var(--planner-text)] focus:border-[var(--planner-accent)] focus:outline-none focus:ring-2 focus:ring-[color-mix(in_srgb,var(--planner-accent)_30%,transparent)]";

export function PlannerHeadlineFields({
  projects,
  projectId,
  headline,
  onChange,
}: {
  projects: PlannerProjectOption[];
  projectId: string;
  headline: string;
  onChange: (next: { projectId: string; headline: string }) => void;
}) {
  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">
        {plannerCopy.headline}
        <select
          className={`${selectClass} mt-1`}
          value={projectId}
          aria-label={plannerCopy.headline}
          onChange={(event) => {
            const next = event.target.value;
            const project = projects.find((item) => item.id === next);
            onChange({ projectId: next, headline: project ? project.name : headline });
          }}
        >
          <option value="">{plannerCopy.customHeadline}</option>
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {project.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">
        {plannerCopy.projectOrHeadline}
        <input
          className={`${fieldClass} mt-1`}
          name="headline"
          value={headline}
          maxLength={80}
          onChange={(event) => {
            const nextHeadline = event.target.value;
            const match = projects.find((project) => project.name === nextHeadline);
            onChange({ projectId: match?.id ?? "", headline: nextHeadline });
          }}
          placeholder="To do"
          aria-label="List title"
        />
      </label>
    </div>
  );
}

export function PlannerShortDescriptionField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">
      {plannerCopy.shortDescription}
      <textarea
        className={`${fieldClass} mt-1 min-h-20`}
        name="shortDescription"
        value={value}
        maxLength={PLANNER_SHORT_DESCRIPTION_MAX}
        onChange={(event) => onChange(event.target.value.slice(0, PLANNER_SHORT_DESCRIPTION_MAX))}
      />
      <span className="mt-1 block text-right text-[11px] text-[var(--planner-muted)]" data-testid="short-description-count">
        {value.length}/{PLANNER_SHORT_DESCRIPTION_MAX}
      </span>
    </label>
  );
}

export { fieldClass, selectClass };
