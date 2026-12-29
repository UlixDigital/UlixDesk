"use client";

import { useActionState } from "react";
import { sendTestEmailAction, setEmailFlowAction } from "@/app/settings/email-actions";
import { EMAIL_FLOWS, emailCopy, type EmailFlow } from "@/lib/email-copy";
import { cn } from "@/lib/cn";
import { ui } from "@/lib/ui";

type Status = { state: "configured"; from: string } | { state: "capture" } | { state: "missing" };

export function EmailNotificationsCard({
  status,
  flows,
  testAddress,
}: {
  status: Status;
  flows: Record<EmailFlow, boolean>;
  testAddress: string;
}) {
  const [test, testAction, sending] = useActionState(sendTestEmailAction, { error: null, notice: null });
  const canSend = status.state !== "missing";

  return (
    <section
      id="email-notifications"
      aria-labelledby="email-notifications-title"
      className="rounded-xl border border-slate-200 bg-surface p-4 shadow-[0_1px_2px_rgba(16,27,45,0.05)] sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 id="email-notifications-title" className="text-lg font-semibold text-ink">
          {emailCopy.title}
        </h2>
        <span
          id="smtp-status"
          className={cn(
            "max-w-full break-all rounded-full px-2.5 py-1 text-xs font-semibold ring-1",
            status.state === "configured"
              ? "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:text-emerald-500"
              : "bg-amber-50 text-amber-900 ring-amber-200 dark:text-amber-400",
          )}
        >
          {status.state === "configured"
            ? emailCopy.configured(status.from)
            : status.state === "capture"
              ? emailCopy.captureOnly
              : emailCopy.notConfigured}
        </span>
      </div>
      <p className="mt-1 text-sm text-slate-600">{emailCopy.intro}</p>

      <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
        {EMAIL_FLOWS.map((flow) => (
          <FlowSwitch key={flow} flow={flow} enabled={flows[flow]} />
        ))}
      </ul>

      <form action={testAction} className="mt-4 flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
        <button type="submit" className={ui.secondaryButton} disabled={sending || !canSend}>
          {sending ? emailCopy.sendingTest : emailCopy.sendTest}
        </button>
        <p className="text-sm text-slate-600">
          {canSend ? emailCopy.testHint(testAddress) : emailCopy.testUnconfigured}
        </p>
      </form>
      {test.error ? (
        <p role="alert" className="mt-3 text-sm text-rose-700">
          {test.error}
        </p>
      ) : null}
      {test.notice ? (
        <p role="status" className="mt-3 text-sm font-medium text-ink">
          {test.notice}
        </p>
      ) : null}
    </section>
  );
}

function FlowSwitch({ flow, enabled }: { flow: EmailFlow; enabled: boolean }) {
  const [state, action, pending] = useActionState(setEmailFlowAction, { error: null });
  const copy = emailCopy.flows[flow];
  const labelId = `email-flow-${flow}-label`;
  const descriptionId = `email-flow-${flow}-description`;
  return (
    <li className="py-3">
      <form action={action} className="flex items-start justify-between gap-4">
        <input type="hidden" name="flow" value={flow} readOnly />
        <input type="hidden" name="enabled" value={enabled ? "false" : "true"} readOnly />
        <div className="min-w-0">
          <p id={labelId} className="text-sm font-semibold text-ink">
            {copy.label}
          </p>
          <p id={descriptionId} className="mt-0.5 text-sm text-slate-600">
            {copy.description}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span aria-hidden="true" className="w-7 text-right text-xs font-semibold text-slate-600">
            {enabled ? emailCopy.on : emailCopy.off}
          </span>
          <button
            id={`email-flow-${flow}`}
            type="submit"
            role="switch"
            aria-checked={enabled}
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            disabled={pending}
            className={cn(
              "relative inline-flex h-6 w-11 rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-60",
              enabled ? "bg-primary-700" : "bg-slate-400",
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform",
                enabled && "translate-x-5",
              )}
            />
          </button>
        </div>
      </form>
      {state.error ? (
        <p role="alert" className="mt-2 text-sm text-rose-700">
          {state.error}
        </p>
      ) : null}
    </li>
  );
}
