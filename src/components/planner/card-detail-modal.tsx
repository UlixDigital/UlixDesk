"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import type { PlannerCardRecord } from "@/lib/planner";
import { plannerCopy } from "@/lib/planner-copy";

const secondaryBtn =
  "rounded-lg border border-[var(--planner-card-border)] bg-[var(--planner-header-btn)] px-3 py-1.5 text-sm font-medium text-[var(--planner-text)] hover:bg-[var(--planner-header-btn-hover)]";
/* Fixed blue: white text on the dark-theme accent is too faint. */
const primaryBtn = "rounded-lg bg-[#0c66e4] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#0055cc]";

function formatReceived(value: string) {
  return new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function CardDetailModal({
  card,
  listTitle,
  onClose,
  onEdit,
  onToggleComplete,
  onDelete,
  onCreateProjectTask,
}: {
  card: PlannerCardRecord;
  listTitle: string;
  onClose: () => void;
  onEdit: () => void;
  onToggleComplete: () => void;
  onDelete: () => Promise<void>;
  onCreateProjectTask: () => void;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="planner-canvas fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" data-testid="card-detail-modal">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-detail-title"
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--planner-card-border)] bg-[var(--planner-modal)] text-[var(--planner-text)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--planner-pane-header-line)] px-5 py-4">
          <div className="min-w-0">
            <h2
              id="card-detail-title"
              className={cn("break-words text-lg font-semibold", card.completed && "text-[var(--planner-muted)] line-through")}
            >
              {card.title}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--planner-muted)]">
              {plannerCopy.inList} {listTitle}
            </p>
          </div>
          <button type="button" className="text-sm text-[var(--planner-muted)] hover:text-[var(--planner-text)]" onClick={onClose}>
            {plannerCopy.close}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" data-testid="card-detail-body">
          {card.source === "GMAIL" ? (
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[var(--planner-muted)]" data-testid="card-detail-source">
              {card.accountDomain ? (
                <span className="rounded-full bg-[var(--planner-header-btn)] px-2 py-0.5 text-[var(--planner-text)]">
                  {card.accountDomain}
                </span>
              ) : null}
              {card.sender ? <span>From {card.sender}</span> : null}
              {card.receivedAt ? <span>{formatReceived(card.receivedAt)}</span> : null}
            </div>
          ) : null}
          <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">{plannerCopy.description}</h3>
          {card.shortDescription ? (
            <p
              className="whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]"
              data-testid="card-detail-description"
            >
              {card.shortDescription}
            </p>
          ) : (
            <p className="text-sm text-[var(--planner-muted)]">{plannerCopy.noDescription}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--planner-pane-header-line)] px-5 py-4">
          <button type="button" className="text-sm font-medium text-rose-700" onClick={() => void onDelete()}>
            {plannerCopy.delete}
          </button>
          <div className="flex flex-wrap items-center gap-2">
            {card.externalUrl ? (
              <a className={secondaryBtn} href={card.externalUrl} target="_blank" rel="noopener noreferrer">
                {plannerCopy.openInGmail}
              </a>
            ) : null}
            <button type="button" className={secondaryBtn} aria-pressed={card.completed} onClick={onToggleComplete}>
              {card.completed ? plannerCopy.markIncomplete : plannerCopy.markComplete}
            </button>
            <button type="button" className={secondaryBtn} onClick={onCreateProjectTask}>
              Create project task
            </button>
            <button type="button" className={primaryBtn} onClick={onEdit}>
              {plannerCopy.edit}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
