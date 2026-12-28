import type { Metadata } from "next";
import Link from "next/link";
import { DeskCustomersPanel } from "@/components/desk/desk-customers-panel";
import { deskCopy } from "@/lib/desk-copy";
import { listDeskCustomers, listPendingDeskInvites } from "@/lib/portal-customers";

export const metadata: Metadata = {
  title: "Customers",
};

export default async function DeskCustomersPage() {
  const [invites, customers] = await Promise.all([listPendingDeskInvites(), listDeskCustomers()]);
  return (
    <div>
      <p className="text-sm text-slate-500">
        <Link href="/desk" className="text-accent hover:underline">
          {deskCopy.backToDesk}
        </Link>
        <span aria-hidden="true"> / </span>
        {deskCopy.customers}
      </p>
      <h1 className="mt-3 text-2xl font-semibold text-ink">{deskCopy.customers}</h1>
      <p className="mt-1 text-sm text-slate-600">
        Invite customers to the support portal. Email sending is on hold, so copy each invite link.
      </p>
      <div className="mt-6">
        <DeskCustomersPanel invites={invites} customers={customers} />
      </div>
    </div>
  );
}
