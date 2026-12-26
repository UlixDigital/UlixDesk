"use client";

import { PLANNER_SHORT_DESCRIPTION_MAX, plannerCopy } from "@/lib/planner-copy";
import type { PlannerProjectOption } from "@/lib/planner";

const fieldClass =
  "block w-full rounded-lg border border-white/15 bg-[#12182b] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/30";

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
      <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
        {plannerCopy.headline}
        <select
          className={`${fieldClass} mt-1`}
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
      <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
        {plannerCopy.projectOrHeadline}
        <input
          className={`${fieldClass} mt-1`}
          name="headline"
          value={headline}
          maxLength={200}
          onChange={(event) => {
            const nextHeadline = event.target.value;
            const match = projects.find((project) => project.name === nextHeadline);
            onChange({ projectId: match?.id ?? "", headline: nextHeadline });
          }}
          placeholder="AI Shopping Companion"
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
    <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
      {plannerCopy.shortDescription}
      <textarea
        className={`${fieldClass} mt-1 min-h-20`}
        name="shortDescription"
        value={value}
        maxLength={PLANNER_SHORT_DESCRIPTION_MAX}
        onChange={(event) => onChange(event.target.value.slice(0, PLANNER_SHORT_DESCRIPTION_MAX))}
      />
      <span className="mt-1 block text-right text-[11px] text-slate-400" data-testid="short-description-count">
        {value.length}/{PLANNER_SHORT_DESCRIPTION_MAX}
      </span>
    </label>
  );
}

export { fieldClass };
