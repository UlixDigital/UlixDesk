import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DeskCommentsThread } from "@/components/desk/desk-comments";
import { DeskStatusBadge, DeskUrgencyBadge } from "@/components/desk/desk-badges";
import { DeskRichTextView } from "@/components/desk/desk-rich-text";
import { LocalDateTime } from "@/components/local-date-time";
import { PortalAttachments } from "@/components/portal/portal-attachments";
import { listPortalTicketComments } from "@/lib/desk-comments";
import { deskCopy } from "@/lib/desk-copy";
import { isSafeHttpUrl } from "@/lib/desk-html";
import { deskTicketKey } from "@/lib/desk-workflow";
import { portalCopy } from "@/lib/portal-copy";
import { getCurrentPortalCustomer } from "@/lib/portal-session";
import { findPortalTicket } from "@/lib/portal-tickets";

export const metadata: Metadata = {
  title: "Ticket",
};

export default async function PortalTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const customer = await getCurrentPortalCustomer();
  if (!customer) redirect("/portal/login");
  const { id } = await params;
  const ticket = await findPortalTicket(customer.id, id);
  if (!ticket) notFound();

  const comments = await listPortalTicketComments(ticket.id);

  return (
    <div>
      <p className="text-sm text-slate-500">
        <Link href="/portal" className="text-accent hover:underline">
          {portalCopy.backToTickets}
        </Link>
        <span aria-hidden="true"> / </span>
        {deskTicketKey(ticket.ticketNumber)}
      </p>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-accent">{deskTicketKey(ticket.ticketNumber)}</p>
          <h1 className="mt-1 text-2xl font-semibold text-ink">{ticket.summary}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <DeskStatusBadge status={ticket.status} />
          <DeskUrgencyBadge urgency={ticket.urgency} />
        </div>
      </div>

      <div className="mt-6 space-y-6">
        <section className="rounded-xl border border-slate-200 bg-surface p-5">
          <h2 className="text-sm font-semibold text-ink">{deskCopy.detailsHeading}</h2>
          <div className="mt-3">
            <DeskRichTextView html={ticket.detailsHtml} />
          </div>
        </section>
        {ticket.websiteUrl && isSafeHttpUrl(ticket.websiteUrl) ? (
          <section className="rounded-xl border border-slate-200 bg-surface p-5">
            <h2 className="text-sm font-semibold text-ink">{deskCopy.websiteLabel}</h2>
            <a
              href={ticket.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-sm text-accent hover:underline"
            >
              {ticket.websiteUrl}
            </a>
          </section>
        ) : null}
        <section className="rounded-xl border border-slate-200 bg-surface p-5">
          <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{portalCopy.reporterLabel}</dt>
              <dd className="mt-1 text-ink">
                {customer.name}
                <span className="mt-0.5 block text-slate-600">{ticket.reporterEmail}</span>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.dueDateLabel}</dt>
              <dd className="mt-1 text-ink">
                <LocalDateTime iso={ticket.dueDate?.toISOString() ?? null} dateOnly />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.createdLabel}</dt>
              <dd className="mt-1 text-ink">
                <LocalDateTime iso={ticket.createdAt.toISOString()} />
              </dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deskCopy.updatedLabel}</dt>
              <dd className="mt-1 text-ink">
                <LocalDateTime iso={ticket.updatedAt.toISOString()} />
              </dd>
            </div>
          </dl>
        </section>
        <PortalAttachments ticketId={ticket.id} attachments={ticket.attachments} />
        <DeskCommentsThread
          ticketId={ticket.id}
          comments={comments}
          endpoint={`/api/portal/tickets/${ticket.id}/comments`}
          audience="portal"
        />
      </div>
    </div>
  );
}
