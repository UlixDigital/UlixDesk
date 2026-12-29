"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { saveOnboardingAction } from "@/app/onboarding/actions";
import { ClientFields } from "@/components/client-fields";
import { describedBy, Field, useSyncedState } from "@/components/form-field";
import { PlusIcon } from "@/components/icons";
import { ProjectFields } from "@/components/project-fields";
import { submitWithoutFormReset } from "@/components/submit-without-form-reset";
import { cn } from "@/lib/cn";
import { CURRENCIES, currencyOptionLabel } from "@/lib/currencies";
import type { OnboardingClientChoice } from "@/lib/onboarding";
import {
  emptyOnboardingProject,
  emptyOnboardingValues,
  ONBOARDING_PROJECT_MAX,
  type OnboardingMode,
  type OnboardingState,
  type OnboardingSummary,
} from "@/lib/onboarding-validation";
import { ui } from "@/lib/ui";

type Props = {
  clients: OnboardingClientChoice[];
  defaultCurrency: string;
};

const cardClass =
  "rounded-xl border border-slate-200 bg-surface p-4 shadow-[0_1px_2px_rgba(16,27,45,0.05)] sm:p-6";

export function ClientOnboarding(props: Props) {
  // A new key drops the saved result and every field for the next onboarding.
  const [round, setRound] = useState(0);
  return <OnboardingRound key={round} {...props} onRestart={() => setRound((value) => value + 1)} />;
}

function OnboardingRound({ clients, defaultCurrency, onRestart }: Props & { onRestart: () => void }) {
  const [state, formAction, isPending] = useActionState<OnboardingState, FormData>(saveOnboardingAction, {
    errors: {},
    values: emptyOnboardingValues(defaultCurrency),
    summary: null,
  });
  const formRef = useRef<HTMLFormElement>(null);
  const focusId = useRef<string | null>(null);
  const serverKey = JSON.stringify(state.values);
  const [mode, setMode] = useSyncedState<OnboardingMode>(state.values.mode, serverKey);
  const [clientId, setClientId] = useSyncedState(state.values.existingClientId, serverKey);
  const [blocks, setBlocks] = useSyncedState(state.values.projects, serverKey);
  const [lastNumber, setLastNumber] = useState(1);
  const selected = clients.find((client) => client.id === clientId);
  const { errors } = state;
  const hasErrors = Object.keys(errors).length > 0;

  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  useEffect(() => {
    if (!focusId.current) return;
    document.getElementById(focusId.current)?.focus();
    focusId.current = null;
  }, [blocks]);

  function addProject() {
    const next = Math.max(lastNumber, ...blocks.map((block) => Number(block.key.slice(1)))) + 1;
    setLastNumber(next);
    setBlocks([...blocks, emptyOnboardingProject(`p${next}`)]);
    focusId.current = `project-p${next}-name`;
  }

  function removeProject(key: string) {
    setBlocks(blocks.filter((block) => block.key !== key));
    focusId.current = "onboarding-add-project";
  }

  if (state.summary) {
    return <Confirmation summary={state.summary} onRestart={onRestart} />;
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Client Onboarding</h1>
      <p className="mt-2 text-sm text-slate-600">
        Add or choose a client, then register the work you will track for them. Everything saves together.
      </p>
      <form
        ref={formRef}
        action={formAction}
        className="mt-6 space-y-6"
        noValidate
        onSubmit={(event) => submitWithoutFormReset(event, formAction)}
      >
        {hasErrors ? (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {errors.form ?? "Check the highlighted fields and try again. Nothing has been saved."}
          </div>
        ) : null}

        <section aria-labelledby="onboarding-client-heading" className={cn(cardClass, "space-y-5")}>
          <SectionHeading id="onboarding-client-heading" step={1} title="Client">
            Create a new client, or register work for one you already have.
          </SectionHeading>
          <fieldset>
            <legend className="sr-only">Client type</legend>
            <div className="flex flex-col gap-1 rounded-lg border border-line bg-page p-1 sm:flex-row">
              <ModeChoice value="new" label="Create new client" mode={mode} onChange={setMode} />
              <ModeChoice value="existing" label="Select existing client" mode={mode} onChange={setMode} />
            </div>
          </fieldset>
          {/* Both panels stay mounted so switching back keeps what was typed. */}
          <div className="space-y-5" hidden={mode !== "new"}>
            <ClientFields values={state.values.client} errors={errors.client ?? {}} autoFocusName />
          </div>
          <div className="space-y-4" hidden={mode !== "existing"}>
            <Field
              id="onboarding-client"
              label="Client"
              required
              error={errors.existingClientId}
              hint={
                clients.length > 0
                  ? "Only active clients are listed."
                  : "There are no active clients yet. Choose Create new client."
              }
            >
              <select
                id="onboarding-client"
                name="existingClientId"
                value={clientId}
                onChange={(event) => setClientId(event.target.value)}
                aria-invalid={errors.existingClientId ? true : undefined}
                aria-describedby={describedBy(
                  "onboarding-client-hint",
                  errors.existingClientId ? "onboarding-client-error" : undefined,
                )}
                className={cn(ui.input, errors.existingClientId && ui.inputError)}
              >
                <option value="">Choose a client</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.name} ({client.currency})
                  </option>
                ))}
              </select>
            </Field>
            {selected ? <ClientSummary client={selected} /> : null}
          </div>
        </section>

        <section aria-labelledby="onboarding-projects-heading" className={cn(cardClass, "space-y-5")}>
          <SectionHeading id="onboarding-projects-heading" step={2} title="Project registration">
            Register one or more projects. Each one is linked to the client above.
          </SectionHeading>
          {blocks.map((block, index) => (
            <fieldset key={block.key} className="space-y-5 rounded-lg border border-slate-200 p-4">
              <legend className="px-1 text-sm font-semibold text-ink">Project {index + 1}</legend>
              {blocks.length > 1 ? (
                <div className="flex justify-end">
                  <button type="button" className={ui.quietDangerButton} onClick={() => removeProject(block.key)}>
                    Remove<span className="sr-only"> project {index + 1}</span>
                  </button>
                </div>
              ) : null}
              <input type="hidden" name="projectKey" value={block.key} readOnly />
              <ProjectFields
                values={block}
                errors={errors.projects?.[block.key] ?? {}}
                idPrefix={`project-${block.key}`}
                namePrefix={`project-${block.key}-`}
              />
            </fieldset>
          ))}
          <button
            id="onboarding-add-project"
            type="button"
            className={ui.secondaryButton}
            onClick={addProject}
            disabled={blocks.length >= ONBOARDING_PROJECT_MAX}
          >
            <PlusIcon className="h-4 w-4" />
            Add another project
          </button>
        </section>

        <div className="flex flex-col sm:flex-row sm:justify-end">
          <button type="submit" className={ui.primaryButton} disabled={isPending}>
            {isPending ? "Saving…" : "Complete onboarding"}
          </button>
        </div>
      </form>
    </div>
  );
}

function SectionHeading({
  id,
  step,
  title,
  children,
}: {
  id: string;
  step: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Step {step} of 2</p>
      <h2 id={id} className="mt-1 text-lg font-semibold text-ink">
        {title}
      </h2>
      <p className="mt-1 text-sm text-slate-600">{children}</p>
    </div>
  );
}

function ModeChoice({
  value,
  label,
  mode,
  onChange,
}: {
  value: OnboardingMode;
  label: string;
  mode: OnboardingMode;
  onChange: (value: OnboardingMode) => void;
}) {
  return (
    <label className="flex-1 cursor-pointer">
      <input
        type="radio"
        name="mode"
        value={value}
        checked={mode === value}
        onChange={() => onChange(value)}
        className="peer sr-only"
      />
      <span className="block rounded-md px-3 py-2 text-center text-sm font-semibold text-slate-600 hover:text-ink peer-checked:bg-primary-700 peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
        {label}
      </span>
    </label>
  );
}

function ClientSummary({ client }: { client: OnboardingClientChoice }) {
  const currency = CURRENCIES.find((item) => item.code === client.currency);
  return (
    <div role="group" aria-label="Selected client" className="rounded-lg border border-slate-200 bg-page p-4">
      <p className="break-words text-sm font-semibold text-ink">{client.name}</p>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <SummaryItem label="Currency">{currency ? currencyOptionLabel(currency) : client.currency}</SummaryItem>
        <SummaryItem label="Primary email">{client.primaryEmail ?? "None on file"}</SummaryItem>
        <SummaryItem label="Active projects">{client.activeProjectCount}</SummaryItem>
      </dl>
    </div>
  );
}

function SummaryItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words font-medium text-slate-800">{children}</dd>
    </div>
  );
}

function Confirmation({ summary, onRestart }: { summary: OnboardingSummary; onRestart: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const count = summary.projects.length;

  useEffect(() => {
    headingRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <div className="mx-auto max-w-2xl">
      <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-ink focus:outline-none">
        Onboarding complete
      </h1>
      <p role="status" className="mt-2 text-sm text-slate-600">
        {count === 1 ? "1 project is" : `${count} projects are`} registered for {summary.client.name}.
      </p>
      <section aria-label="Onboarding summary" className={cn(cardClass, "mt-6 space-y-5")}>
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Client</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <p className="break-words text-base font-semibold text-ink">{summary.client.name}</p>
            <span className="rounded-full bg-primary-50 px-2.5 py-1 text-xs font-semibold text-accent ring-1 ring-primary-100">
              {summary.client.isNew ? "New client" : "Existing client"}
            </span>
          </div>
        </div>
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {count === 1 ? "Project" : "Projects"}
          </h2>
          <ul className="mt-2 divide-y divide-slate-200 rounded-lg border border-slate-200">
            {summary.projects.map((project) => (
              <li key={project.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                <span className="min-w-0 break-words text-sm font-medium text-ink">{project.name}</span>
                <span className="text-xs text-slate-500">{project.billable ? "Billable" : "Non-billable"}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:flex-wrap">
          <Link href="/clients" className={ui.secondaryButton}>
            Clients
          </Link>
          <Link href="/projects" className={ui.secondaryButton}>
            Project Registry
          </Link>
          <button type="button" className={cn(ui.primaryButton, "sm:ml-auto")} onClick={onRestart}>
            Onboard another client
          </button>
        </div>
      </section>
    </div>
  );
}
