import { boardPriorityMeta, boardStatusMeta, type BoardPriority, type BoardStatus } from "@/lib/board-workflow";
import { cn } from "@/lib/cn";

export function BoardStatusBadge({ status }: { status: BoardStatus }) {
  const meta = boardStatusMeta[status];
  return (
    <span
      data-board-status={status}
      className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", meta.badgeClass)}
    >
      {meta.label}
    </span>
  );
}

export function BoardPriorityBadge({ priority }: { priority: BoardPriority }) {
  const meta = boardPriorityMeta[priority];
  return (
    <span
      data-board-priority={priority}
      className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", meta.badgeClass)}
    >
      {meta.label}
    </span>
  );
}

export function assigneeInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}
