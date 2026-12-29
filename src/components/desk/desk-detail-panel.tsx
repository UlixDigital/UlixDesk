"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DeskDropzone } from "@/components/desk/desk-dropzone";
import { DeskStatusBadge, DeskUrgencyBadge } from "@/components/desk/desk-badges";
import { DeskReporter } from "@/components/desk/desk-reporter";
import { LocalDateTime } from "@/components/local-date-time";
import { deskCopy } from "@/lib/desk-copy";
import { DESK_SAFE_IMAGE_MIMES } from "@/lib/desk-attachments";
import {
  DESK_TICKET_URGENCIES,
  deskUrgencyMeta,
  type DeskTicketStatus,
  type DeskTicketUrgency,
  type DeskTransition,
} from "@/lib/desk-workflow";
import { taskCopy } from "@/lib/task-copy";
import { ui } from "@/lib/ui";

type Person = { id: string; name: string; email: string };

type Attachment = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** Extra line under the size, such as who uploaded it. */
  meta?: string;
  canDelete?: boolean;
};

async function patchTicket(ticketId: string, body: Record<string, unknown>) {
  const response = await fetch(`/api/desk/tickets/${ticketId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  return { ok: response.ok, error: payload.error as string | undefined };
}

// Workflow buttons carry no `transition` utility, so a theme change repaints them at once.
const workflowPrimaryBase =
  "inline-flex items-center justify-center rounded-lg px-5 py-2.5 text-sm font-semibold text-white shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60";
const workflowSecondary =
  "inline-flex items-center justify-center rounded-lg bg-surface px-3 py-1.5 text-sm font-medium text-ink ring-1 ring-slate-300 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-60";

function workflowButtonClass({ to, emphasis }: DeskTransition) {
  if (to === "CANCELLED") return ui.quietDangerButton;
  if (emphasis === "secondary") return workflowSecondary;
  if (to === "COMPLETED") return `${workflowPrimaryBase} bg-green-700 hover:bg-green-800`;
  if (to === "CHANGES_REQUIRED") return `${workflowPrimaryBase} bg-orange-700 hover:bg-orange-800`;
  return `${workflowPrimaryBase} bg-primary-700 hover:bg-accent dark:hover:bg-primary-600`;
}

export function WorkflowActionBar({
  transitions,
  error,
  pending,
  onMove,
}: {
  transitions: readonly DeskTransition[];
  error: string;
  pending: boolean;
  onMove: (to: DeskTicketStatus) => void;
}) {
  const groups = [
    { label: deskCopy.primaryActions, items: transitions.filter((item) => item.emphasis === "primary") },
    { label: deskCopy.secondaryActions, items: transitions.filter((item) => item.emphasis === "secondary") },
  ].filter((group) => group.items.length);

  return (
    <section aria-label={deskCopy.workflowHeading} className="rounded-xl border border-slate-200 bg-surface p-4">
      {error ? (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-stretch gap-x-6 gap-y-4">
        {groups.map((group, index) => (
          <div
            key={group.label}
            role="group"
            aria-label={group.label}
            className={index ? "sm:border-l sm:border-slate-200 sm:pl-6" : undefined}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group.label}</p>
            <div className="mt-2 flex min-h-10 flex-wrap items-center gap-2">
              {group.items.map((transition) => (
                <button
                  key={transition.to}
                  type="button"
                  data-emphasis={transition.emphasis}
                  className={workflowButtonClass(transition)}
                  disabled={pending}
                  onClick={() => onMove(transition.to)}
                >
                  {transition.label}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function DeskWorkflowButtons({
  ticketId,
  transitions,
}: {
  ticketId: string;
  transitions: readonly DeskTransition[];
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function move(to: DeskTicketStatus) {
    setPending(true);
    setError("");
    const result = await patchTicket(ticketId, { status: to });
    setPending(false);
    if (!result.ok) setError(result.error ?? "Could not update the ticket.");
    // Refresh on failure too: someone else may have moved the ticket.
    router.refresh();
  }

  return <WorkflowActionBar transitions={transitions} error={error} pending={pending} onMove={move} />;
}

export function DeskAttachmentsSection({
  basePath,
  attachments,
}: {
  /** Upload URL. Each file is read or deleted at `${basePath}/${id}`. */
  basePath: string;
  attachments: Attachment[];
}) {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function upload() {
    if (!files.length) return;
    setPending(true);
    setError("");
    const form = new FormData();
    for (const file of files) form.append("attachment", file);
    const response = await fetch(basePath, {
      method: "POST",
      body: form,
    });
    const payload = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(payload.error ?? "Could not upload the attachment.");
      return;
    }
    setFiles([]);
    router.refresh();
  }

  async function remove(file: Attachment) {
    if (!window.confirm(taskCopy.confirmDeleteAttachment(file.fileName))) return;
    setPending(true);
    setError("");
    const response = await fetch(`${basePath}/${file.id}`, { method: "DELETE" });
    const payload = await response.json();
    setPending(false);
    if (!response.ok) setError(payload.error ?? "Could not delete the attachment.");
    router.refresh();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-5">
      <h2 className="text-sm font-semibold text-ink">{deskCopy.attachmentsHeading}</h2>
      {error ? (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      ) : null}
      {attachments.length ? (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {attachments.map((file) => {
            const href = `${basePath}/${file.id}`;
            const image = DESK_SAFE_IMAGE_MIMES.has(file.mimeType);
            return (
              <li key={file.id} className="rounded-lg border border-slate-200 bg-page p-3">
                {image ? (
                  // Authenticated preview uses the download route with nosniff.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={href} alt={file.fileName} className="mb-2 max-h-40 rounded-md object-contain" />
                ) : null}
                <a href={href} className="text-sm font-medium break-all text-accent hover:underline">
                  {file.fileName}
                </a>
                <p className="text-xs text-slate-500">{Math.max(1, Math.round(file.sizeBytes / 1024))} KB</p>
                {file.meta ? <p className="text-xs text-slate-500">{file.meta}</p> : null}
                {file.canDelete ? (
                  <button
                    type="button"
                    className="mt-2 text-xs font-medium text-rose-700 hover:underline disabled:opacity-60"
                    aria-label={`${taskCopy.deleteAttachment} ${file.fileName}`}
                    disabled={pending}
                    onClick={() => remove(file)}
                  >
                    {taskCopy.deleteAttachment}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-500">No attachments yet.</p>
      )}
      <div className="mt-3">
        <DeskDropzone files={files} onChange={setFiles} />
        {files.length ? (
          <button type="button" className={`${ui.secondaryButton} mt-3`} disabled={pending} onClick={upload}>
            {deskCopy.addAttachments}
          </button>
        ) : null}
      </div>
    </section>
  );
}

export function DeskMetaSidebar({
  ticketId,
  status,
  urgency,
  assigneeId,
  dueDate,
  reporterEmail,
  source,
  customer,
  createdBy,
  createdAt,
  updatedAt,
  assignees,
}: {
  ticketId: string;
  status: DeskTicketStatus;
  urgency: DeskTicketUrgency | null;
  assigneeId: string | null;
  dueDate: string | null;
  reporterEmail: string;
  source: string;
  customer: { name: string; email: string; company: string | null } | null;
  createdBy: Person | null;
  createdAt: string;
  updatedAt: string;
  assignees: Person[];
}) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function patch(body: Record<string, unknown>) {
    setPending(true);
    setError("");
    const result = await patchTicket(ticketId, body);
    setPending(false);
    if (!result.ok) {
      setError(result.error ?? "Could not update the ticket.");
      return;
    }
    router.refresh();
  }

  return (
    <aside className="rounded-xl border border-slate-200 bg-surface p-4">
      {error ? (
        <p role="alert" className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      ) : null}
      <dl className="space-y-4 text-sm">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.assigneeLabel}</dt>
          <dd className="mt-1">
            <select
              aria-label={deskCopy.assigneeLabel}
              className={ui.select}
              value={assigneeId ?? ""}
              disabled={pending}
              onChange={(event) => patch({ assigneeId: event.target.value || null })}
            >
              <option value="">{deskCopy.unassigned}</option>
              {assignees.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.reporterLabel}</dt>
          <dd className="mt-1">
            <DeskReporter
              reporterEmail={reporterEmail}
              customer={customer}
              createdByName={createdBy?.name}
            />
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.urgencyLabel}</dt>
          <dd className="mt-1 space-y-2">
            <DeskUrgencyBadge urgency={urgency} />
            <select
              aria-label={deskCopy.urgencyLabel}
              className={ui.select}
              value={urgency ?? ""}
              disabled={pending}
              onChange={(event) => patch({ urgency: event.target.value || null })}
            >
              <option value="">None</option>
              {DESK_TICKET_URGENCIES.map((value) => (
                <option key={value} value={value}>
                  {deskUrgencyMeta[value].label}
                </option>
              ))}
            </select>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.dueDateLabel}</dt>
          <dd className="mt-1 text-ink">{dueDate ? dueDate.slice(0, 10) : "—"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Status</dt>
          <dd className="mt-1">
            <DeskStatusBadge status={status} />
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.sourceLabel}</dt>
          <dd className="mt-1 text-ink">{source === "PORTAL" ? deskCopy.sourcePortal : deskCopy.sourceInternal}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.createdByLabel}</dt>
          <dd className="mt-1 text-ink">{createdBy?.name ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.createdLabel}</dt>
          <dd className="mt-1 text-ink">
            <LocalDateTime iso={createdAt} />
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.updatedLabel}</dt>
          <dd className="mt-1 text-ink">
            <LocalDateTime iso={updatedAt} />
          </dd>
        </div>
      </dl>
    </aside>
  );
}
