import { deskStatusMeta, deskUrgencyMeta, type DeskTicketStatus, type DeskTicketUrgency } from "@/lib/desk-workflow";
import { cn } from "@/lib/cn";

export function DeskStatusBadge({ status }: { status: DeskTicketStatus }) {
  const meta = deskStatusMeta[status];
  return (
    <span
      data-desk-status={status}
      className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", meta.badgeClass)}
    >
      {meta.label}
    </span>
  );
}

export function DeskUrgencyBadge({ urgency }: { urgency: DeskTicketUrgency | null }) {
  if (!urgency) return <span className="text-sm text-slate-500">—</span>;
  const meta = deskUrgencyMeta[urgency];
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", meta.badgeClass)}>
      {meta.label}
    </span>
  );
}
