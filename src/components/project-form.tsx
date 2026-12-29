"use client";

import Link from "next/link";
import { useActionState, useEffect, type ReactNode } from "react";
import { describedBy, Field, useSyncedState } from "@/components/form-field";
import { ProjectFields } from "@/components/project-fields";
import { submitWithoutFormReset } from "@/components/submit-without-form-reset";
import { StatusBadge } from "@/components/status-badge";
import { cn } from "@/lib/cn";
import type { ClientOption } from "@/lib/project-display";
import { ui } from "@/lib/ui";
import type { ProjectFormState } from "@/lib/project-validation";

type SaveAction = (
  previous: ProjectFormState,
  formData: FormData,
) => Promise<ProjectFormState>;

export function ProjectForm({
  action,
  initialState,
  title,
  description,
  submitLabel,
  cancelHref,
  projectId,
  clients,
  badge,
  banner,
  autoFocusName = false,
  after,
}: {
  action: SaveAction;
  initialState: ProjectFormState;
  title: string;
  description: string;
  submitLabel: string;
  cancelHref: string;
  projectId?: string;
  clients: ClientOption[];
  badge?: "Active" | "Archived";
  banner?: ReactNode;
  autoFocusName?: boolean;
  after?: ReactNode;
}) {
  const [state, formAction, isPending] = useActionState(action, initialState);
  const serverKey = JSON.stringify(state.values);
  const [clientId, setClientId] = useSyncedState(
    state.values.clientId,
    serverKey,
  );
  const selectedClient = clients.find((client) => client.id === clientId);

  useEffect(() => {
    const order = ["name", "description", "clientId"] as const;
    const fieldIds = {
      name: "project-name",
      description: "project-description",
      clientId: "project-client",
    };
    for (const field of order) {
      if (state.errors[field]) {
        document.getElementById(fieldIds[field])?.focus();
        break;
      }
    }
  }, [state]);

  const hasErrors = Object.values(state.errors).some(Boolean);

  return (
    <div className="mx-auto max-w-2xl">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
        <ol className="flex flex-wrap items-center gap-2">
          <li>
            <Link
              href="/projects"
              className="font-medium hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Projects
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li className="text-ink">{title}</li>
        </ol>
      </nav>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">
          {title}
        </h1>
        {badge ? <StatusBadge status={badge} /> : null}
      </div>
      <p className="mt-2 text-sm text-slate-600">{description}</p>
      {banner ? <div className="mt-4">{banner}</div> : null}
      <form
        action={formAction}
        className="mt-6 space-y-5 rounded-xl border border-slate-200 bg-surface p-4 shadow-[0_1px_2px_rgba(16,27,45,0.05)] sm:p-6"
        noValidate
        onSubmit={(event) => submitWithoutFormReset(event, formAction)}
      >
        {projectId ? (
          <input type="hidden" name="id" value={projectId} readOnly />
        ) : null}
        {hasErrors ? (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {state.errors.form ?? "Check the highlighted fields and try again."}
          </div>
        ) : null}
        <ProjectFields values={state.values} errors={state.errors} autoFocusName={autoFocusName}>
          <Field
            id="project-client"
            label="Client"
            error={state.errors.clientId}
            hint={
              selectedClient?.archived
                ? undefined
                : "Choose one active client, or leave this blank."
            }
          >
            <select
              id="project-client"
              name="clientId"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              aria-invalid={state.errors.clientId ? true : undefined}
              aria-describedby={describedBy(
                selectedClient?.archived
                  ? "project-client-archived"
                  : "project-client-hint",
                state.errors.clientId ? "project-client-error" : undefined,
              )}
              className={cn(ui.input, state.errors.clientId && ui.inputError)}
            >
              <option value="">No client</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.archived ? `${client.name} (Archived)` : client.name}
                </option>
              ))}
            </select>
            {selectedClient?.archived ? (
              <p
                id="project-client-archived"
                className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-600"
              >
                <StatusBadge status="Archived" />
                <span>
                  This client is archived. The project keeps this link until you
                  choose an active client or clear it.
                </span>
              </p>
            ) : null}
          </Field>
        </ProjectFields>
        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:justify-end">
          <Link href={cancelHref} className={ui.secondaryButton}>
            Cancel
          </Link>
          <SubmitButton label={submitLabel} pending={isPending} />
        </div>
      </form>
      {after ? <div className="mt-8">{after}</div> : null}
    </div>
  );
}

function SubmitButton({ label, pending }: { label: string; pending: boolean }) {
  return (
    <button type="submit" className={ui.primaryButton} disabled={pending}>
      {pending ? "Saving…" : label}
    </button>
  );
}
