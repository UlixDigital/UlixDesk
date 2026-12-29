"use client";

import type { ReactNode } from "react";
import { describedBy, Field, useSyncedState } from "@/components/form-field";
import { cn } from "@/lib/cn";
import type { ProjectFieldErrors, ProjectFormValues } from "@/lib/project-validation";
import { rateCopy } from "@/lib/rate-copy";
import { ui } from "@/lib/ui";

/**
 * The name, description, and billable inputs shared by the project form and
 * client onboarding. `children` renders between the description and billable.
 */
export function ProjectFields({
  values,
  errors,
  idPrefix = "project",
  namePrefix = "",
  autoFocusName = false,
  children,
}: {
  values: Pick<ProjectFormValues, "name" | "description" | "billable">;
  errors: ProjectFieldErrors;
  idPrefix?: string;
  namePrefix?: string;
  autoFocusName?: boolean;
  children?: ReactNode;
}) {
  const serverKey = JSON.stringify(values);
  const [name, setName] = useSyncedState(values.name, serverKey);
  const [details, setDetails] = useSyncedState(values.description, serverKey);
  const [billable, setBillable] = useSyncedState(values.billable, serverKey);

  return (
    <>
      <Field
        id={`${idPrefix}-name`}
        label="Name"
        required
        error={errors.name}
      >
        <input
          id={`${idPrefix}-name`}
          name={`${namePrefix}name`}
          type="text"
          required
          autoFocus={autoFocusName}
          autoComplete="off"
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={
            errors.name ? `${idPrefix}-name-error` : undefined
          }
          className={cn(ui.input, errors.name && ui.inputError)}
        />
      </Field>
      <Field
        id={`${idPrefix}-description`}
        label="Description"
        error={errors.description}
        hint="Optional details about the work."
      >
        <textarea
          id={`${idPrefix}-description`}
          name={`${namePrefix}description`}
          rows={4}
          maxLength={2000}
          value={details}
          onChange={(event) => setDetails(event.target.value)}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={describedBy(
            `${idPrefix}-description-hint`,
            errors.description ? `${idPrefix}-description-error` : undefined,
          )}
          className={cn(
            ui.input,
            "min-h-28 resize-y",
            errors.description && ui.inputError,
          )}
        />
      </Field>
      {children}
      <div>
        <label className="flex cursor-pointer items-start gap-3">
          <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0">
            <input
              id={`${idPrefix}-billable`}
              name={`${namePrefix}billable`}
              type="checkbox"
              value="on"
              checked={billable}
              onChange={(event) => setBillable(event.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full bg-slate-300 transition-colors peer-checked:bg-primary-700 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-5"
            />
          </span>
          <span>
            <span className="text-sm font-medium text-slate-800">
              Billable
            </span>
            <span className="mt-0.5 block text-xs text-slate-500">
              {rateCopy.projectBillableHint}
            </span>
          </span>
        </label>
      </div>
    </>
  );
}
