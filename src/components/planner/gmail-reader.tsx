"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { plannerCopy } from "@/lib/planner-copy";
import { sanitizeGmailBody } from "@/lib/planner-gmail-html";
import { plannerListDisplayTitle } from "@/lib/planner-list-title";
import { selectClass } from "@/components/planner/planner-fields";

type ReaderItem = {
  id: string;
  title: string;
  sender: string | null;
  receivedAt: string | null;
  externalUrl: string | null;
  accountDomain: string | null;
};

type MoveList = {
  id: string;
  title: string;
  projectName: string | null;
};

type EmailPayload = {
  bodyHtml: string;
};

function formatInboxTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function GmailReader({
  item,
  lists,
  onClose,
  onMove,
  onDelete,
}: {
  item: ReaderItem;
  lists: MoveList[];
  onClose: () => void;
  onMove: (listId: string) => void;
  onDelete: () => void;
}) {
  const [bodyHtml, setBodyHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    setBodyHtml(null);
    setError(null);
    void fetch(`/api/planner/inbox/${encodeURIComponent(item.id)}/email`, {
      headers: { accept: "application/json" },
    })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as { email?: EmailPayload; error?: string } | null;
        if (!response.ok || !payload?.email) {
          throw new Error(payload?.error || plannerCopy.gmailReadFailed);
        }
        return payload.email.bodyHtml;
      })
      .then((html) => {
        if (!cancelled) setBodyHtml(sanitizeGmailBody({ html }));
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : plannerCopy.gmailReadFailed);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  const safeBody = bodyHtml ?? "";

  return createPortal(
    <div className="planner-canvas fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" data-testid="gmail-reader">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gmail-reader-subject"
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--planner-card-border)] bg-[var(--planner-modal)] text-[var(--planner-text)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--planner-pane-header-line)] px-5 py-4">
          <h2 id="gmail-reader-subject" className="text-lg font-semibold text-[var(--planner-text)]" data-testid="gmail-reader-subject">
            {item.title}
          </h2>
          <button type="button" className="text-sm text-[var(--planner-muted)] hover:text-[var(--planner-text)]" onClick={onClose}>
            {plannerCopy.close}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--planner-muted)]">
            {item.accountDomain ? (
              <span className="rounded-full bg-[var(--planner-header-btn)] px-2 py-0.5 text-[var(--planner-text)]" data-testid="gmail-reader-account">
                {item.accountDomain}
              </span>
            ) : null}
            {item.sender ? <span data-testid="gmail-reader-from">From {item.sender}</span> : null}
            {item.receivedAt ? <span>{formatInboxTime(item.receivedAt)}</span> : null}
          </div>
          {error ? (
            <p className="mt-4 text-sm text-rose-400" role="alert">
              {error}
            </p>
          ) : bodyHtml == null ? (
            <p className="mt-4 text-sm text-[var(--planner-muted)]" data-testid="gmail-reader-loading">
              {plannerCopy.gmailLoading}
            </p>
          ) : safeBody ? (
            <div
              className="gmail-email-body mt-4 text-sm leading-relaxed text-[var(--planner-text)] [&_a]:text-[var(--planner-accent)] [&_a]:underline [&_blockquote]:my-2 [&_blockquote]:border-l-2 [&_blockquote]:border-[var(--planner-card-border)] [&_blockquote]:pl-3 [&_li]:my-1 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5"
              data-testid="gmail-reader-body"
              dangerouslySetInnerHTML={{ __html: safeBody }}
            />
          ) : (
            <p className="mt-4 text-sm text-[var(--planner-muted)]">{plannerCopy.gmailEmptyBody}</p>
          )}
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[var(--planner-pane-header-line)] px-5 py-4">
          {item.externalUrl ? (
            <a
              className="rounded-lg bg-[var(--planner-accent)] px-3 py-1.5 text-sm font-semibold text-white"
              href={item.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {plannerCopy.openInGmail}
            </a>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-end gap-3">
            {lists.length > 0 ? (
              <label className="block text-xs text-[var(--planner-muted)]">
                {plannerCopy.moveToBoard}
                <select
                  className={`${selectClass} mt-1`}
                  defaultValue=""
                  aria-label={plannerCopy.moveToBoard}
                  onChange={(event) => {
                    const listId = event.target.value;
                    if (listId) onMove(listId);
                  }}
                >
                  <option value="">Choose a list</option>
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {plannerListDisplayTitle(list)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <button type="button" className="rounded-lg px-2 py-1.5 text-sm text-rose-400 hover:bg-[var(--planner-header-btn)]" onClick={onDelete}>
              {plannerCopy.delete}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
