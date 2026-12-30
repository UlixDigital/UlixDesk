"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CalendarIcon, DownloadIcon, UsersIcon, BuildingIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import { supportReportCopy as copy } from "@/lib/support-report-copy";
import {
  SUPPORT_RANGES,
  supportReportQuery,
  type SupportReportFilters,
  type SupportReportTab,
} from "@/lib/support-report-query";
import { ui } from "@/lib/ui";

type Option = { id: string; label: string };

export function ReportControls({
  filters,
  tab,
  assignees,
  customers,
}: {
  filters: SupportReportFilters;
  tab: SupportReportTab;
  assignees: Option[];
  customers: Option[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function apply(next: Partial<SupportReportFilters>) {
    const query = supportReportQuery({ ...filters, ...next }, { tab });
    startTransition(() => router.push(`/desk/reports${query}`));
  }

  return (
    <div
      role="group"
      aria-label="Report filters"
      aria-busy={pending}
      className="flex flex-wrap items-center gap-2"
    >
      <Select
        label={copy.rangeLabel}
        icon={<CalendarIcon className="h-4 w-4" />}
        value={filters.range}
        onChange={(value) => apply({ range: value as SupportReportFilters["range"] })}
        className="w-48"
      >
        {SUPPORT_RANGES.map((range) => (
          <option key={range.value} value={range.value}>
            {range.label}
          </option>
        ))}
      </Select>
      <Select
        label={copy.assigneeLabel}
        icon={<UsersIcon className="h-4 w-4" />}
        value={filters.assigneeId}
        onChange={(value) => apply({ assigneeId: value })}
        className="w-44"
      >
        <option value="">{copy.allAssignees}</option>
        <option value="unassigned">{copy.unassigned}</option>
        {assignees.map((person) => (
          <option key={person.id} value={person.id}>
            {person.label}
          </option>
        ))}
      </Select>
      <Select
        label={copy.customerLabel}
        icon={<BuildingIcon className="h-4 w-4" />}
        value={filters.customerId}
        onChange={(value) => apply({ customerId: value })}
        className="w-44"
      >
        <option value="">{copy.allCustomers}</option>
        <option value="none">{copy.noCustomer}</option>
        {customers.map((customer) => (
          <option key={customer.id} value={customer.id}>
            {customer.label}
          </option>
        ))}
      </Select>
      {/* A plain link, so the browser downloads the file instead of routing to it. */}
      <a href={`/desk/reports/export${supportReportQuery(filters)}`} download className={ui.primaryButton}>
        <DownloadIcon className="h-4 w-4" />
        {copy.export}
      </a>
    </div>
  );
}

function Select({
  label,
  icon,
  value,
  onChange,
  className,
  children,
}: {
  label: string;
  icon: React.ReactNode;
  value: string;
  onChange: (value: string) => void;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("relative block", className)}>
      <span className="sr-only">{label}</span>
      <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
        {icon}
      </span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(ui.select, "truncate pl-9")}
      >
        {children}
      </select>
    </label>
  );
}
