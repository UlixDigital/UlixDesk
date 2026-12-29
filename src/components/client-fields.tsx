"use client";

import { useId, useState } from "react";
import { describedBy, Field, useSyncedState } from "@/components/form-field";
import { cn } from "@/lib/cn";
import { CURRENCIES, currencyOptionLabel } from "@/lib/currencies";
import { rateCopy } from "@/lib/rate-copy";
import { ui } from "@/lib/ui";
import { isValidEmail, type ClientFieldErrors, type ClientFormValues } from "@/lib/validation";

/** The client inputs shared by the client form and client onboarding. */
export function ClientFields({
  values,
  errors,
  autoFocusName = false,
  newClient = false,
}: {
  values: ClientFormValues;
  errors: ClientFieldErrors;
  autoFocusName?: boolean;
  /** New-client forms skip the "rates already saved" helper. */
  newClient?: boolean;
}) {
  const serverKey = JSON.stringify(values);
  const [name, setName] = useSyncedState(values.name, serverKey);
  const [phone, setPhone] = useSyncedState(values.phone, serverKey);
  const [address, setAddress] = useSyncedState(values.address, serverKey);
  const [billingAddress, setBillingAddress] = useSyncedState(values.billingAddress, serverKey);
  const [currency, setCurrency] = useSyncedState(values.currency, serverKey);

  return (
    <>
      <Field
        id="client-name"
        label="Name"
        required
        error={errors.name}
      >
        <input
          id="client-name"
          name="name"
          type="text"
          required
          autoFocus={autoFocusName}
          autoComplete="organization"
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "client-name-error" : undefined}
          className={cn(ui.input, errors.name && ui.inputError)}
        />
      </Field>
      <Field
        id="client-currency"
        label={rateCopy.currencyLabel}
        required
        error={errors.currency}
        hint={newClient ? rateCopy.currencyNewHint : `${rateCopy.currencyHint} ${rateCopy.currencyKeepHint}`}
      >
        <select
          id="client-currency"
          name="currency"
          required
          value={currency}
          onChange={(event) => setCurrency(event.target.value)}
          aria-invalid={errors.currency ? true : undefined}
          aria-describedby={describedBy(
            "client-currency-hint",
            errors.currency ? "client-currency-error" : undefined,
          )}
          className={cn(ui.input, errors.currency && ui.inputError)}
        >
          {CURRENCIES.map((item) => (
            <option key={item.code} value={item.code}>
              {currencyOptionLabel(item)}
            </option>
          ))}
        </select>
      </Field>
      <EmailField
        emails={values.emails}
        draft={values.emailDraft}
        error={errors.emails}
      />
      <Field id="client-phone" label="Phone" error={errors.phone}>
        <input
          id="client-phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          maxLength={40}
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
          aria-invalid={errors.phone ? true : undefined}
          aria-describedby={
            errors.phone ? "client-phone-error" : undefined
          }
          className={cn(ui.input, errors.phone && ui.inputError)}
        />
      </Field>
      <Field
        id="client-address"
        label="Address"
        error={errors.address}
        hint="Street, city, and anything else you want on file."
      >
        <textarea
          id="client-address"
          name="address"
          rows={4}
          autoComplete="street-address"
          maxLength={1000}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          aria-invalid={errors.address ? true : undefined}
          aria-describedby={describedBy(
            "client-address-hint",
            errors.address ? "client-address-error" : undefined,
          )}
          className={cn(
            ui.input,
            "min-h-28 resize-y",
            errors.address && ui.inputError,
          )}
        />
      </Field>
      <Field
        id="client-billing-address"
        label="Billing address"
        error={errors.billingAddress}
        hint="Printed in the To block on invoices. If this is blank, the address above is used."
      >
        <textarea
          id="client-billing-address"
          name="billingAddress"
          rows={4}
          autoComplete="billing street-address"
          maxLength={1000}
          value={billingAddress}
          onChange={(event) => setBillingAddress(event.target.value)}
          aria-invalid={errors.billingAddress ? true : undefined}
          aria-describedby={describedBy(
            "client-billing-address-hint",
            errors.billingAddress ? "client-billing-address-error" : undefined,
          )}
          className={cn(
            ui.input,
            "min-h-28 resize-y",
            errors.billingAddress && ui.inputError,
          )}
        />
      </Field>
    </>
  );
}

function EmailField({
  emails,
  draft,
  error,
}: {
  emails: string[];
  draft: string;
  error?: string;
}) {
  const hintId = useId();
  const serverKey = JSON.stringify({ emails, draft });
  const [seenKey, setSeenKey] = useState(serverKey);
  const [localEmails, setLocalEmails] = useState(emails);
  const [localDraft, setLocalDraft] = useState(draft);
  const [localError, setLocalError] = useState<string | null>(null);

  if (seenKey !== serverKey) {
    setSeenKey(serverKey);
    setLocalEmails(emails);
    setLocalDraft(draft);
    setLocalError(null);
  }

  const message = localError ?? error;

  function addEmails(raw: string) {
    const parts = raw
      .split(/[\s,;]+/)
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean);
    if (parts.length === 0) return;

    const next = [...localEmails];
    const seen = new Set(next);
    let invalid: string | null = null;

    for (const part of parts) {
      if (!isValidEmail(part)) {
        invalid = part;
        break;
      }
      if (!seen.has(part)) {
        seen.add(part);
        next.push(part);
      }
    }

    if (invalid) {
      setLocalEmails(next);
      setLocalDraft(invalid);
      setLocalError(`"${invalid}" is not a valid email address.`);
      return;
    }

    if (next.length === localEmails.length) {
      setLocalDraft("");
      setLocalError("That email is already added.");
      return;
    }

    setLocalEmails(next);
    setLocalDraft("");
    setLocalError(null);
  }

  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor="client-email" className="text-sm font-medium text-slate-800">
          Billing emails
        </label>
        <span className="text-xs text-slate-500">Optional</span>
      </div>
      <div
        className={cn(
          "rounded-lg border bg-surface shadow-sm",
          message ? "border-rose-400" : "border-slate-300",
        )}
      >
        {localEmails.length > 0 ? (
          <ul aria-label="Billing emails" className="flex flex-wrap gap-2 px-3 pt-3">
            {localEmails.map((email) => (
              <li key={email}>
                <input type="hidden" name="emails" value={email} readOnly />
                <span className="inline-flex items-center gap-1 rounded-full bg-primary-50 py-1 pr-1 pl-2.5 text-sm text-accent ring-1 ring-primary-100">
                  <span className="max-w-[16rem] truncate">{email}</span>
                  <button
                    type="button"
                    className="rounded-full px-1.5 text-base leading-none text-accent hover:bg-primary-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    aria-label={`Remove ${email}`}
                    onClick={() => {
                      setLocalEmails(localEmails.filter((item) => item !== email));
                      setLocalError(null);
                    }}
                  >
                    ×
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-col gap-2 p-2 sm:flex-row">
          <input
            id="client-email"
            name="emailDraft"
            type="text"
            inputMode="email"
            autoComplete="email"
            maxLength={254}
            placeholder="name@company.com"
            value={localDraft}
            aria-invalid={message ? true : undefined}
            aria-describedby={describedBy(
              hintId,
              message ? "client-email-error" : undefined,
            )}
            onChange={(event) => {
              setLocalDraft(event.target.value);
              setLocalError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === ",") {
                event.preventDefault();
                addEmails(localDraft);
              }
            }}
            className="min-w-0 flex-1 rounded-md px-2 py-1.5 text-sm text-ink placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            className={ui.secondaryButton}
            onClick={() => addEmails(localDraft)}
            disabled={localDraft.trim() === ""}
          >
            Add email
          </button>
        </div>
      </div>
      <p id={hintId} className="mt-1.5 text-xs text-slate-500">
        These prefill the To field when you email an invoice. Press Enter or choose Add email. You can add more than one.
      </p>
      {message ? (
        <p id="client-email-error" className="mt-1.5 text-sm text-rose-700">
          {message}
        </p>
      ) : null}
    </div>
  );
}
