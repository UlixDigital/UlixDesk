"use client";

import Link from "next/link";
import { useActionState, useEffect, type ReactNode } from "react";
import { ClientFields } from "@/components/client-fields";
import { submitWithoutFormReset } from "@/components/submit-without-form-reset";
import { cn } from "@/lib/cn";
import { ui } from "@/lib/ui";
import type { ClientFormState } from "@/lib/validation";

type SaveAction = (
  previous: ClientFormState,
  formData: FormData,
) => Promise<ClientFormState>;

export function ClientForm({
  action,
  initialState,
  title,
  description,
  submitLabel,
  cancelHref,
  clientId,
  badge,
  banner,
  after,
  autoFocusName = false,
}: {
  action: SaveAction;
  initialState: ClientFormState;
  title: string;
  description: string;
  submitLabel: string;
  cancelHref: string;
  clientId?: string;
  badge?: "Active" | "Archived";
  banner?: ReactNode;
  after?: ReactNode;
  autoFocusName?: boolean;
}) {
  const [state, formAction, isPending] = useActionState(action, initialState);

  useEffect(() => {
    const order = ["name", "currency", "emails", "phone", "address", "billingAddress"] as const;
    const fieldIds = {
      name: "client-name",
      currency: "client-currency",
      emails: "client-email",
      phone: "client-phone",
      address: "client-address",
      billingAddress: "client-billing-address",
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
              href="/clients"
              className="font-medium hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Clients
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
        {clientId ? (
          <input type="hidden" name="id" value={clientId} readOnly />
        ) : null}
        {hasErrors ? (
          <div
            role="alert"
            className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
          >
            {state.errors.form ??
              "Check the highlighted fields and try again."}
          </div>
        ) : null}
        <ClientFields
          values={state.values}
          errors={state.errors}
          autoFocusName={autoFocusName}
          newClient={!clientId}
        />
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

function StatusBadge({ status }: { status: "Active" | "Archived" }) {
  const archived = status === "Archived";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
        archived
          ? "bg-amber-50 text-amber-900 ring-1 ring-amber-200"
          : "bg-primary-50 text-accent ring-1 ring-primary-100",
      )}
    >
      {status}
    </span>
  );
}

function SubmitButton({ label, pending }: { label: string; pending: boolean }) {
  return (
    <button type="submit" className={ui.primaryButton} disabled={pending}>
      {pending ? "Saving…" : label}
    </button>
  );
}
