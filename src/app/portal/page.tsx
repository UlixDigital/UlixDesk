import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DeskStatusBadge, DeskUrgencyBadge } from "@/components/desk/desk-badges";
import { LocalDateTime } from "@/components/local-date-time";
import { PlusIcon } from "@/components/icons";
import { portalCopy } from "@/lib/portal-copy";
import { getCurrentPortalCustomer } from "@/lib/portal-session";
import { listPortalTickets } from "@/lib/portal-tickets";
import { ui } from "@/lib/ui";

export const metadata: Metadata = {
  title: "My Tickets",
};

export default async function PortalHomePage() {
  const customer = await getCurrentPortalCustomer();
  if (!customer) redirect("/portal/login");
  const tickets = await listPortalTickets(customer.id);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-ink">{portalCopy.myTickets}</h1>
          <p className="mt-1 text-sm text-slate-600">Tickets you submitted to Ulix Digital support.</p>
        </div>
        <Link href="/portal/new" className={ui.primaryButton}>
          <PlusIcon className="h-4 w-4" />
          {portalCopy.submitRequest}
        </Link>
      </div>

      {tickets.length === 0 ? (
        <div className="mt-6 rounded-xl border border-dashed border-slate-300 bg-surface px-6 py-16 text-center">
          <h2 className="text-lg font-semibold text-ink">{portalCopy.emptyTitle}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{portalCopy.emptyBody}</p>
        </div>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-surface">
          <table className="min-w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Key</th>
                <th className="px-4 py-3 font-semibold">Summary</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Urgency</th>
                <th className="px-4 py-3 font-semibold">Due</th>
                <th className="px-4 py-3 font-semibold">Files</th>
                <th className="px-4 py-3 font-semibold">Updated</th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => (
                <tr key={ticket.id} className="border-b border-slate-200 last:border-0 hover:bg-primary-50/60">
                  <td className="whitespace-nowrap px-4 py-3 font-medium text-accent">
                    <Link href={`/portal/tickets/${ticket.id}`} className="hover:underline">
                      {ticket.key}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-ink">
                    <Link href={`/portal/tickets/${ticket.id}`} className="hover:underline">
                      {ticket.summary}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <DeskStatusBadge status={ticket.status} />
                  </td>
                  <td className="px-4 py-3">
                    <DeskUrgencyBadge urgency={ticket.urgency} />
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <LocalDateTime iso={ticket.dueDate} dateOnly />
                  </td>
                  <td className="px-4 py-3 text-slate-600">{ticket.attachmentCount}</td>
                  <td className="px-4 py-3 text-slate-600">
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
