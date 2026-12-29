import type { Metadata } from "next";
import Link from "next/link";
import { DeskFilters } from "@/components/desk/desk-filters";
import { DeskStatusBadge, DeskUrgencyBadge } from "@/components/desk/desk-badges";
import { DeskReporter } from "@/components/desk/desk-reporter";
import { PlusIcon } from "@/components/icons";
import { LocalDateTime } from "@/components/local-date-time";
import { deskCopy } from "@/lib/desk-copy";
import { deskTicketCounts, listDeskAssignees, listDeskTickets } from "@/lib/desk";
import { ui } from "@/lib/ui";

export const metadata: Metadata = {
  title: deskCopy.title,
};

export default async function DeskPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; status?: string; urgency?: string; assigneeId?: string }>;
}) {
  const params = await searchParams;
  const search = (params.search ?? "").trim();
  const status = params.status ?? "";
  const urgency = params.urgency ?? "";
  const assigneeId = params.assigneeId ?? "";
  const [tickets, counts, assignees] = await Promise.all([
    listDeskTickets({ search, status, urgency, assigneeId }),
    deskTicketCounts(),
    listDeskAssignees(),
  ]);
  const filtered = Boolean(search || status || urgency || assigneeId);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink">{deskCopy.title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {deskCopy.intro} {deskCopy.ticketCount(counts.total)}
            {counts.open ? ` · ${counts.open} open` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/desk/customers" className={ui.secondaryButton}>
            {deskCopy.customers}
          </Link>
          <Link href="/desk/new" className={ui.primaryButton}>
            <PlusIcon className="h-4 w-4" />
            {deskCopy.newTicket}
          </Link>
        </div>
      </div>

      <DeskFilters
        search={search}
        status={status}
        urgency={urgency}
        assigneeId={assigneeId}
        assignees={assignees}
      />

      {tickets.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-surface px-6 py-16 text-center">
          <h2 className="text-lg font-semibold text-ink">
            {filtered ? deskCopy.noMatchesTitle : deskCopy.emptyTitle}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            {filtered ? deskCopy.noMatchesBody : deskCopy.emptyBody}
          </p>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-surface">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-3 font-semibold">Key</th>
                <th className="min-w-44 px-3 py-3 font-semibold">Summary</th>
                <th className="px-3 py-3 font-semibold">Status</th>
                <th className="px-3 py-3 font-semibold">Urgency</th>
                <th className="px-3 py-3 font-semibold">Reporter</th>
                <th className="px-3 py-3 font-semibold">Assignee</th>
                <th className="px-3 py-3 font-semibold">Due</th>
                <th className="px-3 py-3 font-semibold">Files</th>
                <th className="px-3 py-3 font-semibold">Updated</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => (
                <tr key={ticket.id} className="border-b border-slate-200 last:border-0 hover:bg-primary-50/60">
                  <td className="whitespace-nowrap px-3 py-3 font-medium text-accent">
                    <Link href={`/desk/${ticket.id}`} className="hover:underline">
                      {ticket.key}
                    </Link>
                  </td>
                  <td className="px-3 py-3 text-ink">
                    <Link href={`/desk/${ticket.id}`} className="hover:underline">
                      {ticket.summary}
                    </Link>
                  </td>
                  <td className="px-3 py-3">
                    <DeskStatusBadge status={ticket.status} />
                  </td>
                  <td className="px-3 py-3">
                    <DeskUrgencyBadge urgency={ticket.urgency} />
                  </td>
                  <td className="px-3 py-3 text-slate-600">
                    <DeskReporter
                      reporterEmail={ticket.reporterEmail}
                      customer={ticket.customer}
                      createdByName={ticket.createdBy?.name}
                    />
                  </td>
                  <td className="px-3 py-3 text-slate-600">{ticket.assignee?.name ?? deskCopy.unassigned}</td>
                  <td className="px-3 py-3 text-slate-600">
                    <LocalDateTime iso={ticket.dueDate} dateOnly />
                  </td>
                  <td className="px-3 py-3 text-slate-600">{ticket.attachmentCount}</td>
                  <td className="px-3 py-3 text-slate-600">
                    <LocalDateTime iso={ticket.updatedAt} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
