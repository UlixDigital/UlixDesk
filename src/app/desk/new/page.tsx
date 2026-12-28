import type { Metadata } from "next";
import { DeskCreateForm } from "@/components/desk/desk-create-form";
import { deskCopy } from "@/lib/desk-copy";
import { requireUser } from "@/lib/auth";
import { listDeskReporterCustomers } from "@/lib/desk";

export const metadata: Metadata = {
  title: "New ticket",
};

export default async function NewDeskTicketPage() {
  const user = await requireUser();
  const customers = await listDeskReporterCustomers();
  return (
    <div>
      <h1 className="text-2xl font-semibold text-ink">{deskCopy.createTitle}</h1>
      <p className="mt-1 text-sm text-slate-600">{deskCopy.createIntro}</p>
      <DeskCreateForm defaultEmail={user.email} customers={customers} />
    </div>
  );
}
