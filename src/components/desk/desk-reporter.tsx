import { deskCopy } from "@/lib/desk-copy";

export type DeskReporterCustomer = {
  id?: string;
  name: string;
  email: string;
  company?: string | null;
};

export function DeskReporter({
  reporterEmail,
  customer,
  createdByName,
}: {
  reporterEmail: string;
  customer: DeskReporterCustomer | null;
  createdByName?: string | null;
}) {
  if (customer) {
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-ink">{customer.name}</span>
          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-400/40">
            {deskCopy.customerBadge}
          </span>
        </div>
        <p className="text-slate-600">{customer.email}</p>
        {customer.company ? <p className="text-xs text-slate-500">{customer.company}</p> : null}
      </div>
    );
  }

  const fallback = reporterEmail || createdByName || "—";
  return <span className="text-ink">{fallback}</span>;
}
