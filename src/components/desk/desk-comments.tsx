"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { LocalDateTime } from "@/components/local-date-time";
import { DeskRichTextView } from "@/components/desk/desk-rich-text";
import { deskCopy } from "@/lib/desk-copy";
import { cn } from "@/lib/cn";
import { ui } from "@/lib/ui";

export type DeskCommentView = {
  id: string;
  authorType: "STAFF" | "CUSTOMER";
  /** Project tasks store CUSTOMER where tickets store PUBLIC. */
  visibility?: "INTERNAL" | "PUBLIC" | "CUSTOMER";
  authorName: string;
  body: string;
  createdAt: string;
  /** A preformatted time. Without it, the browser's local time is shown. */
  createdAtLabel?: string;
};

type CommentFilter = "all" | "public" | "internal";
type ComposerTab = "internal" | "public";

function isInternal(comment: DeskCommentView) {
  return comment.visibility === "INTERNAL";
}

export function DeskCommentsThread({
  ticketId,
  comments,
  endpoint,
  audience = "staff",
  publicVisibility = "PUBLIC",
  customerHelper = deskCopy.customerCommentHelper,
  customerSubmitLabel = deskCopy.sendCustomerComment,
}: {
  ticketId?: string;
  comments: DeskCommentView[];
  endpoint: string;
  audience?: "staff" | "portal";
  /** Value posted for the Customer Comments tab. */
  publicVisibility?: "PUBLIC" | "CUSTOMER";
  customerHelper?: string;
  customerSubmitLabel?: string;
}) {
  const router = useRouter();
  const staff = audience === "staff";
  // Each tab keeps its own draft, so an internal note can never show up in the customer composer.
  const [drafts, setDrafts] = useState<Record<ComposerTab, string>>({ internal: "", public: "" });
  const [errors, setErrors] = useState<Record<ComposerTab, string>>({ internal: "", public: "" });
  const [sending, setSending] = useState<Record<ComposerTab, boolean>>({ internal: false, public: false });
  const inFlight = useRef<Record<ComposerTab, boolean>>({ internal: false, public: false });
  const [tab, setTab] = useState<ComposerTab>("internal");
  const [filter, setFilter] = useState<CommentFilter>("all");

  const visible = useMemo(() => {
    if (!staff || filter === "all") return comments;
    if (filter === "internal") return comments.filter(isInternal);
    return comments.filter((comment) => !isInternal(comment));
  }, [comments, filter, staff]);

  const composerTab: ComposerTab = staff ? tab : "public";
  const body = drafts[composerTab];
  const pending = sending[composerTab];

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    // Everything below is bound to the tab that submitted, even if the user switches tabs meanwhile.
    const from = composerTab;
    const text = drafts[from];
    if (inFlight.current[from]) return;
    inFlight.current[from] = true;
    setDrafts((current) => ({ ...current, [from]: "" }));
    setSending((current) => ({ ...current, [from]: true }));
    setErrors((current) => ({ ...current, [from]: "" }));
    const payload = staff
      ? { body: text, visibility: from === "internal" ? "INTERNAL" : publicVisibility }
      : { body: text };
    let failure: string | null = null;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        failure = result?.error ?? deskCopy.commentSendFailed;
      }
    } catch {
      failure = deskCopy.commentSendFailed;
    }
    inFlight.current[from] = false;
    setSending((current) => ({ ...current, [from]: false }));
    if (failure !== null) {
      setDrafts((current) => ({ ...current, [from]: text }));
      setErrors((current) => ({ ...current, [from]: failure }));
      return;
    }
    router.refresh();
  }

  const composerInternal = staff && tab === "internal";
  const fieldLabel = staff
    ? composerInternal
      ? deskCopy.internalNotePlaceholder
      : deskCopy.customerCommentPlaceholder
    : deskCopy.replyLabel;
  const submitLabel = staff
    ? composerInternal
      ? deskCopy.addInternalNote
      : customerSubmitLabel
    : deskCopy.sendReply;

  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-5">
      <h2 className="text-sm font-semibold text-ink">{deskCopy.commentsHeading}</h2>
      {staff ? (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Comment filter">
          {(
            [
              ["all", deskCopy.commentFilterAll],
              ["public", deskCopy.customerCommentsTab],
              ["internal", deskCopy.internalNotesTab],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold ring-1",
                filter === value
                  ? "bg-primary-50 text-primary-800 ring-primary-200"
                  : "bg-page text-slate-600 ring-slate-200 hover:bg-slate-50",
              )}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {visible.length ? (
        <ol className="mt-4 space-y-4">
          {visible.map((comment) => {
            const internal = staff && isInternal(comment);
            return (
              <li
                key={comment.id}
                className={cn(
                  "rounded-lg border p-3",
                  internal
                    ? "border-amber-200 bg-amber-50 dark:border-amber-400/40 dark:bg-amber-500/10"
                    : "border-slate-200 bg-page",
                )}
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {internal ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-900 ring-1 ring-amber-300 dark:bg-amber-500/20 dark:text-amber-200 dark:ring-amber-400/40">
                      {deskCopy.internalNoteBadge}
                    </span>
                  ) : comment.authorType === "CUSTOMER" ? (
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-900 ring-1 ring-amber-200 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-400/40">
                      {deskCopy.customerBadge}
                    </span>
                  ) : staff ? (
                    <span className="rounded-full bg-primary-50 px-2 py-0.5 font-semibold text-primary-800">
                      {deskCopy.customerCommentBadge}
                    </span>
                  ) : (
                    <span className="rounded-full bg-primary-50 px-2 py-0.5 font-semibold text-primary-800">
                      {deskCopy.staffBadge}
                    </span>
                  )}
                  <span className="font-medium text-ink">{comment.authorName}</span>
                  <span className="text-slate-500">
                    {comment.createdAtLabel ? (
                      <time dateTime={comment.createdAt}>{comment.createdAtLabel}</time>
                    ) : (
                      <LocalDateTime iso={comment.createdAt} />
                    )}
                  </span>
                </div>
                <div className="mt-2">
                  <DeskRichTextView html={comment.body} />
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-2 text-sm text-slate-500">No comments yet.</p>
      )}
      {staff ? (
        <div className="mt-4" role="tablist" aria-label="Comment type">
          <div className="flex flex-wrap gap-1 rounded-lg bg-page p-1 ring-1 ring-slate-200">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "internal"}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-semibold",
                tab === "internal"
                  ? "bg-amber-100 text-amber-950 shadow-sm dark:bg-amber-500/20 dark:text-amber-100"
                  : "text-slate-600 hover:text-ink",
              )}
              onClick={() => setTab("internal")}
            >
              {deskCopy.internalNotesTab}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "public"}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-semibold",
                tab === "public" ? "bg-surface text-ink shadow-sm" : "text-slate-600 hover:text-ink",
              )}
              onClick={() => setTab("public")}
            >
              {deskCopy.customerCommentsTab}
            </button>
          </div>
        </div>
      ) : null}
      <form
        onSubmit={onSubmit}
        className={cn(
          "mt-3 space-y-2 rounded-lg p-3",
          composerInternal
            ? "border border-amber-300 bg-amber-50/70 dark:border-amber-400/40 dark:bg-amber-500/10"
            : "border border-transparent",
        )}
      >
        {staff ? (
          <p className="text-xs text-slate-600">
            {composerInternal ? deskCopy.internalNoteHelper : customerHelper}
          </p>
        ) : null}
        {(["internal", "public"] as const).map((from) =>
          errors[from] ? (
            <p key={from} role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {from === composerTab ? errors[from] : deskCopy.commentUnsentOnOtherTab[from](errors[from])}
            </p>
          ) : null,
        )}
        <label className="block text-sm font-medium text-ink">
          {fieldLabel}
          <textarea
            // A separate element per tab, so native undo cannot carry one tab's text into the other.
            key={composerTab}
            className={`${ui.input} mt-1 min-h-24`}
            value={body}
            onChange={(event) => {
              const next = event.target.value;
              setDrafts((current) => ({ ...current, [composerTab]: next }));
            }}
            disabled={pending}
            required
          />
        </label>
        <button type="submit" className={ui.primaryButton} disabled={pending}>
          {submitLabel}
        </button>
      </form>
      {ticketId ? <span className="sr-only">{ticketId}</span> : null}
    </section>
  );
}
