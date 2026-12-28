import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalCreateForm } from "@/components/portal/portal-create-form";
import { portalCopy } from "@/lib/portal-copy";
import { getCurrentPortalCustomer } from "@/lib/portal-session";

export const metadata: Metadata = {
  title: "Submit a request",
};

export default async function PortalNewTicketPage() {
  const customer = await getCurrentPortalCustomer();
  if (!customer) redirect("/portal/login");
  return (
    <div>
      <h1 className="text-2xl font-semibold text-ink">{portalCopy.submitRequest}</h1>
      <p className="mt-1 text-sm text-slate-600">Tell the Ulix team what you need help with.</p>
      <PortalCreateForm defaultEmail={customer.email} />
    </div>
  );
}
