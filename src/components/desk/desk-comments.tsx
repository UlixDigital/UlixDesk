"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LocalDateTime } from "@/components/local-date-time";
import { DeskRichTextView } from "@/components/desk/desk-rich-text";
import { deskCopy } from "@/lib/desk-copy";
import { ui } from "@/lib/ui";

export type DeskCommentView = {
  id: string;
  authorType: "STAFF" | "CUSTOMER";
  authorName: string;
  body: string;
  createdAt: string;
};

export function DeskCommentsThread({
  ticketId,
  comments,
  endpoint,
}: {
  ticketId: string;
  comments: DeskCommentView[];
  endpoint: string;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body }),
    });
    const payload = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(payload.error ?? "Could not send the reply.");
      return;
    }
    setBody("");
    router.refresh();
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-5">
      <h2 className="text-sm font-semibold text-ink">{deskCopy.commentsHeading}</h2>
      {comments.length ? (
        <ol className="mt-4 space-y-4">
          {comments.map((comment) => (
            <li key={comment.id} className="rounded-lg border border-slate-200 bg-page p-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span
                  className={
                    comment.authorType === "STAFF"
                      ? "rounded-full bg-primary-50 px-2 py-0.5 font-semibold text-primary-800"
                      : "rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-900"
                  }
                >
                  {comment.authorType === "STAFF" ? deskCopy.staffBadge : deskCopy.customerBadge}
                </span>
                <span className="font-medium text-ink">{comment.authorName}</span>
                <span className="text-slate-500">
                  <LocalDateTime iso={comment.createdAt} />
                </span>
              </div>
              <div className="mt-2">
                <DeskRichTextView html={comment.body} />
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-2 text-sm text-slate-500">No comments yet.</p>
      )}
      <form onSubmit={onSubmit} className="mt-4 space-y-2">
        {error ? (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
        <label className="block text-sm font-medium text-ink">
          {deskCopy.replyLabel}
          <textarea
            className={`${ui.input} mt-1 min-h-24`}
            value={body}
            onChange={(event) => setBody(event.target.value)}
            required
          />
        </label>
        <button type="submit" className={ui.primaryButton} disabled={pending}>
          {deskCopy.sendReply}
        </button>
      </form>
      <span className="sr-only">{ticketId}</span>
    </section>
  );
}
