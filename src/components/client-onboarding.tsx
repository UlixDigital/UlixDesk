"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { saveOnboardingAction } from "@/app/onboarding/actions";
import { ClientFields } from "@/components/client-fields";
import { describedBy, Field, useSyncedState } from "@/components/form-field";
import { PlusIcon } from "@/components/icons";
import { ProjectFields } from "@/components/project-fields";
import { submitWithoutFormReset } from "@/components/submit-without-form-reset";
import { budgetCopy } from "@/lib/budget-copy";
import { cn } from "@/lib/cn";
import { CURRENCIES, currencyOptionLabel } from "@/lib/currencies";
import { moneyPlaceholder } from "@/lib/money";
import type { OnboardingClientChoice } from "@/lib/onboarding";
import {
  emptyOnboardingProject,
  emptyOnboardingValues,
  ONBOARDING_PROJECT_MAX,
  type OnboardingBudgetValues,
  type OnboardingMode,
  type OnboardingProjectErrors,
  type OnboardingProjectValues,
  type OnboardingRateValues,
  type OnboardingState,
  type OnboardingSummary,
} from "@/lib/onboarding-validation";
import { effectiveFromHint, rateCopy } from "@/lib/rate-copy";
import { ui } from "@/lib/ui";

type Props = {
  clients: OnboardingClientChoice[];
  defaultCurrency: string;
  timeZone: string;
  today: string;
  canManageClients: boolean;
};

const cardClass =
  "rounded-xl border border-slate-200 bg-surface p-4 shadow-[0_1px_2px_rgba(16,27,45,0.05)] sm:p-6";

export function ClientOnboarding(props: Props) {
  // A new key drops the saved result and every field for the next onboarding.
  const [round, setRound] = useState(0);
  return <OnboardingRound key={round} {...props} onRestart={() => setRound((value) => value + 1)} />;
}

function OnboardingRound({
  clients,
  defaultCurrency,
  timeZone,
  today,
  canManageClients,
  onRestart,
}: Props & { onRestart: () => void }) {
  const [state, formAction, isPending] = useActionState<OnboardingState, FormData>(saveOnboardingAction, {
    errors: {},
    values: emptyOnboardingValues(defaultCurrency, today),
    summary: null,
  });
  const formRef = useRef<HTMLFormElement>(null);
  const focusId = useRef<string | null>(null);
  const serverKey = JSON.stringify(state.values);
  const [mode, setMode] = useSyncedState<OnboardingMode>(state.values.mode, serverKey);
  const [clientId, setClientId] = useSyncedState(state.values.existingClientId, serverKey);
  const [newClientCurrency, setNewClientCurrency] = useSyncedState(state.values.client.currency, serverKey);
  const [blocks, setBlocks] = useSyncedState(state.values.projects, serverKey);
  const [lastNumber, setLastNumber] = useState(1);
  const selected = clients.find((client) => client.id === clientId);
  const currency = mode === "existing" ? (selected?.currency ?? defaultCurrency) : newClientCurrency;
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
    setBlocks([...blocks, emptyOnboardingProject(`p${next}`, today)]);
    focusId.current = `project-p${next}-name`;
  }

  function removeProject(key: string) {
    setBlocks(blocks.filter((block) => block.key !== key));
    focusId.current = "onboarding-add-project";
  }

  function updateBlock(key: string, patch: Partial<OnboardingProjectValues>) {
    setBlocks(blocks.map((block) => (block.key === key ? { ...block, ...patch } : block)));
  }

  if (state.summary) {
    return <Confirmation summary={state.summary} onRestart={onRestart} canManageClients={canManageClients} />;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">Client Onboarding</h1>
      <p className="mt-2 text-sm text-slate-600">
        Add or choose a client, then register the work you will track for them. Everything saves together.
      </p>
      <form
        ref={formRef}
        action={formAction}
        className="mt-6 space-y-6"
        noValidate
        onChange={(event) => {
          const target = event.target;
          if (target instanceof HTMLSelectElement && target.id === "client-currency") {
            setNewClientCurrency(target.value);
          }
        }}
        onSubmit={(event) => submitWithoutFormReset(event, formAction)}
      >
        {hasErrors ? (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {errors.form ?? "Check the highlighted fields and try again. Nothing has been saved."}
          </div>
        ) : null}

        <section aria-labelledby="onboarding-client-heading" className={cn(cardClass, "space-y-5")}>
          <SectionHeading id="onboarding-client-heading" label="Client details" title="Client details">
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
            <ClientFields values={state.values.client} errors={errors.client ?? {}} autoFocusName newClient />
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
          <SectionHeading id="onboarding-projects-heading" label="Projects" title="Projects">
            Register one or more projects. Each one is linked to the client above. Budget and bill rate
            override are optional.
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
                values={{ name: block.name, description: block.description, billable: block.billable }}
                errors={errors.projects?.[block.key] ?? {}}
                idPrefix={`project-${block.key}`}
                namePrefix={`project-${block.key}-`}
              />
              <ProjectBudgetFields
                projectKey={block.key}
                values={block.budget}
                errors={errors.projects?.[block.key] ?? {}}
                currency={currency}
                onChange={(budget) => updateBlock(block.key, { budget })}
              />
              <ProjectRateFields
                projectKey={block.key}
                values={block.rate}
                errors={errors.projects?.[block.key] ?? {}}
                currency={currency}
                timeZone={timeZone}
                billable={block.billable}
                onChange={(rate) => updateBlock(block.key, { rate })}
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

function budgetHasErrors(errors: OnboardingProjectErrors) {
  return Boolean(
    errors.budgetBasis ||
      errors.budgetAmount ||
      errors.budgetRecurrence ||
      errors.budgetStartsOn ||
      errors.budgetAlertPercent,
  );
}

function rateHasErrors(errors: OnboardingProjectErrors) {
  return Boolean(errors.rateAmount || errors.rateEffectiveFrom);
}

function ProjectBudgetFields({
  projectKey,
  values,
  errors,
  currency,
  onChange,
}: {
  projectKey: string;
  values: OnboardingBudgetValues;
  errors: OnboardingProjectErrors;
  currency: string;
  onChange: (values: OnboardingBudgetValues) => void;
}) {
  const prefix = `project-${projectKey}`;
  const open = budgetHasErrors(errors) || values.amount.trim().length > 0;
  return (
    <details className="rounded-lg border border-slate-200 bg-page p-3" open={open || undefined}>
      <summary className="cursor-pointer text-sm font-semibold text-ink">
        {budgetCopy.title}
        <span className="ml-2 text-xs font-normal text-slate-500">Optional</span>
      </summary>
      <p className="mt-2 text-sm text-slate-600">{budgetCopy.projectBody}</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field id={`${prefix}-budget-basis`} label={budgetCopy.basisLabel} error={errors.budgetBasis}>
          <select
            id={`${prefix}-budget-basis`}
            name={`${prefix}-budgetBasis`}
            value={values.basis}
            onChange={(event) => onChange({ ...values, basis: event.target.value })}
            aria-invalid={errors.budgetBasis ? true : undefined}
            className={cn(ui.input, errors.budgetBasis && ui.inputError)}
          >
            <option value="hours">{budgetCopy.basisHours}</option>
            <option value="cost">{budgetCopy.basisCost}</option>
          </select>
        </Field>
        <Field
          id={`${prefix}-budget-amount`}
          label={budgetCopy.amountLabel}
          error={errors.budgetAmount}
          hint={values.basis === "cost" ? currency : budgetCopy.hoursHint}
        >
          <input
            id={`${prefix}-budget-amount`}
            name={`${prefix}-budgetAmount`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={values.amount}
            onChange={(event) => onChange({ ...values, amount: event.target.value })}
            aria-invalid={errors.budgetAmount ? true : undefined}
            aria-describedby={describedBy(
              `${prefix}-budget-amount-hint`,
              errors.budgetAmount ? `${prefix}-budget-amount-error` : undefined,
            )}
            className={cn(ui.input, errors.budgetAmount && ui.inputError)}
          />
        </Field>
        <Field id={`${prefix}-budget-recurrence`} label={budgetCopy.recurrenceLabel} error={errors.budgetRecurrence}>
          <select
            id={`${prefix}-budget-recurrence`}
            name={`${prefix}-budgetRecurrence`}
            value={values.recurrence}
            onChange={(event) => onChange({ ...values, recurrence: event.target.value })}
            aria-invalid={errors.budgetRecurrence ? true : undefined}
            className={cn(ui.input, errors.budgetRecurrence && ui.inputError)}
          >
            <option value="total">{budgetCopy.recurrenceTotal}</option>
            <option value="weekly">{budgetCopy.recurrenceWeekly}</option>
            <option value="monthly">{budgetCopy.recurrenceMonthly}</option>
          </select>
        </Field>
        <Field
          id={`${prefix}-budget-starts-on`}
          label={budgetCopy.startsOnLabel}
          error={errors.budgetStartsOn}
          hint={budgetCopy.startsOnHint}
        >
          <input
            id={`${prefix}-budget-starts-on`}
            name={`${prefix}-budgetStartsOn`}
            type="date"
            value={values.startsOn}
            onChange={(event) => onChange({ ...values, startsOn: event.target.value })}
            aria-invalid={errors.budgetStartsOn ? true : undefined}
            aria-describedby={describedBy(
              `${prefix}-budget-starts-on-hint`,
              errors.budgetStartsOn ? `${prefix}-budget-starts-on-error` : undefined,
            )}
            className={cn(ui.input, errors.budgetStartsOn && ui.inputError)}
          />
        </Field>
        <Field
          id={`${prefix}-budget-alert`}
          label={budgetCopy.alertLabel}
          error={errors.budgetAlertPercent}
          hint={budgetCopy.alertHint}
        >
          <input
            id={`${prefix}-budget-alert`}
            name={`${prefix}-budgetAlertPercent`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={values.alertPercent}
            onChange={(event) => onChange({ ...values, alertPercent: event.target.value })}
            aria-invalid={errors.budgetAlertPercent ? true : undefined}
            aria-describedby={describedBy(
              `${prefix}-budget-alert-hint`,
              errors.budgetAlertPercent ? `${prefix}-budget-alert-error` : undefined,
            )}
            className={cn(ui.input, errors.budgetAlertPercent && ui.inputError)}
          />
        </Field>
      </div>
      <label className="mt-4 flex items-start gap-2 text-sm text-slate-800">
        <input
          id={`${prefix}-budget-billable-only`}
          name={`${prefix}-budgetBillableOnly`}
          type="checkbox"
          value="on"
          checked={values.billableOnly}
          onChange={(event) => onChange({ ...values, billableOnly: event.target.checked })}
          className="mt-0.5"
        />
        {budgetCopy.billableOnlyLabel}
      </label>
      <label className="mt-3 flex items-start gap-2 text-sm text-slate-800">
        <input
          id={`${prefix}-budget-hard-stop`}
          name={`${prefix}-budgetHardStop`}
          type="checkbox"
          value="on"
          checked={values.hardStop}
          onChange={(event) => onChange({ ...values, hardStop: event.target.checked })}
          className="mt-0.5"
        />
        <span>
          {budgetCopy.hardStopLabel}
          <span className="mt-0.5 block text-xs text-slate-500">{budgetCopy.hardStopHint}</span>
        </span>
      </label>
    </details>
  );
}

function ProjectRateFields({
  projectKey,
  values,
  errors,
  currency,
  timeZone,
  billable,
  onChange,
}: {
  projectKey: string;
  values: OnboardingRateValues;
  errors: OnboardingProjectErrors;
  currency: string;
  timeZone: string;
  billable: boolean;
  onChange: (values: OnboardingRateValues) => void;
}) {
  const prefix = `project-${projectKey}`;
  const open = rateHasErrors(errors) || values.amount.trim().length > 0;
  return (
    <details className="rounded-lg border border-slate-200 bg-page p-3" open={open || undefined}>
      <summary className="cursor-pointer text-sm font-semibold text-ink">
        {rateCopy.projectRateTitle}
        <span className="ml-2 text-xs font-normal text-slate-500">Optional</span>
      </summary>
      <p className="mt-2 text-sm text-slate-600">{rateCopy.projectRateBody}</p>
      {billable ? null : <p className="mt-2 text-sm text-slate-600">{rateCopy.projectNonBillable}</p>}
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field
          id={`${prefix}-rate-amount`}
          label={rateCopy.amountLabel}
          error={errors.rateAmount}
          hint={currency}
        >
          <input
            id={`${prefix}-rate-amount`}
            name={`${prefix}-rateAmount`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            maxLength={16}
            placeholder={moneyPlaceholder(currency)}
            value={values.amount}
            onChange={(event) => onChange({ ...values, amount: event.target.value })}
            aria-invalid={errors.rateAmount ? true : undefined}
            aria-describedby={describedBy(
              `${prefix}-rate-amount-hint`,
              errors.rateAmount ? `${prefix}-rate-amount-error` : undefined,
            )}
            className={cn(ui.input, errors.rateAmount && ui.inputError)}
          />
        </Field>
        <Field
          id={`${prefix}-rate-date`}
          label={rateCopy.effectiveLabel}
          error={errors.rateEffectiveFrom}
          hint={effectiveFromHint(timeZone)}
        >
          <input
            id={`${prefix}-rate-date`}
            name={`${prefix}-rateEffectiveFrom`}
            type="date"
            value={values.effectiveFrom}
            onChange={(event) => onChange({ ...values, effectiveFrom: event.target.value })}
            aria-invalid={errors.rateEffectiveFrom ? true : undefined}
            aria-describedby={describedBy(
              `${prefix}-rate-date-hint`,
              errors.rateEffectiveFrom ? `${prefix}-rate-date-error` : undefined,
            )}
            className={cn(ui.input, errors.rateEffectiveFrom && ui.inputError)}
          />
        </Field>
      </div>
    </details>
  );
}

function SectionHeading({
  id,
  label,
  title,
  children,
}: {
  id: string;
  label: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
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

function Confirmation({
  summary,
  onRestart,
  canManageClients,
}: {
  summary: OnboardingSummary;
  onRestart: () => void;
  canManageClients: boolean;
}) {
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
            {canManageClients ? (
              <Link
                href={`/clients/${summary.client.id}/edit`}
                className="break-words text-base font-semibold text-ink hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                {summary.client.name}
              </Link>
            ) : (
              <p className="break-words text-base font-semibold text-ink">{summary.client.name}</p>
            )}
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
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500">{project.billable ? "Billable" : "Non-billable"}</span>
                  <Link
                    href={`/boards/${project.id}`}
                    className="text-sm font-medium text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Board
                    <span className="sr-only"> for {project.name}</span>
                  </Link>
                  <Link
                    href={`/projects/${project.id}/edit`}
                    className="text-sm font-medium text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Settings
                    <span className="sr-only"> for {project.name}</span>
                  </Link>
                </span>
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
