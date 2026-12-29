import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeskAttachmentsSection, DeskMetaSidebar, DeskWorkflowButtons } from "@/components/desk/desk-detail-panel";
import { DeskCommentsThread } from "@/components/desk/desk-comments";
import { DeskStatusBadge, DeskUrgencyBadge } from "@/components/desk/desk-badges";
import { DeskRichTextView } from "@/components/desk/desk-rich-text";
import { serializeDeskComment } from "@/lib/desk-comments";
import { deskCopy } from "@/lib/desk-copy";
import { findDeskTicket, listDeskAssignees } from "@/lib/desk";
import { isSafeHttpUrl } from "@/lib/desk-html";
import { allowedDeskTransitions, deskTicketKey } from "@/lib/desk-workflow";

export const metadata: Metadata = {
  title: "Ticket",
};

export default async function DeskTicketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [ticket, assignees] = await Promise.all([findDeskTicket(id), listDeskAssignees()]);
  if (!ticket) notFound();

  return (
    <div>
      <p className="text-sm text-slate-500">
        <Link href="/desk" className="text-accent hover:underline">
          {deskCopy.backToDesk}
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

      <div className="mt-5">
        <DeskWorkflowButtons ticketId={ticket.id} transitions={allowedDeskTransitions(ticket.status)} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-6">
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
          <DeskAttachmentsSection
            basePath={`/api/desk/tickets/${ticket.id}/attachments`}
            attachments={ticket.attachments}
          />
          <DeskCommentsThread
            ticketId={ticket.id}
            comments={ticket.comments.map(serializeDeskComment)}
            endpoint={`/api/desk/tickets/${ticket.id}/comments`}
            audience="staff"
          />
        </div>
        <DeskMetaSidebar
          ticketId={ticket.id}
          status={ticket.status}
          urgency={ticket.urgency}
          assigneeId={ticket.assigneeId}
          dueDate={ticket.dueDate?.toISOString() ?? null}
          reporterEmail={ticket.reporterEmail}
          source={ticket.source}
          customer={ticket.customer}
          createdBy={ticket.createdBy}
          createdAt={ticket.createdAt.toISOString()}
          updatedAt={ticket.updatedAt.toISOString()}
          assignees={assignees}
        />
      </div>
    </div>
  );
}
