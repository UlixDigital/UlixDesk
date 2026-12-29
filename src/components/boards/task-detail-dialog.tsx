"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import {
  archiveBoardTaskAction,
  moveBoardTaskAction,
  transitionTaskAction,
  updateTaskDetailAction,
  type BoardActionState,
} from "@/app/boards/actions";
import { BoardPriorityBadge, BoardStatusBadge } from "@/components/boards/board-badges";
import { TaskDetailSidebar, type TaskSidebarPatch } from "@/components/boards/task-detail-sidebar";
import { takeTaskOpened } from "@/components/boards/task-return";
import { DeskCommentsThread } from "@/components/desk/desk-comments";
import { DeskAttachmentsSection, WorkflowActionBar } from "@/components/desk/desk-detail-panel";
import { DeskRichTextEditor, DeskRichTextView } from "@/components/desk/desk-rich-text";
import { boardCopy } from "@/lib/board-copy";
import { isSafeHttpUrl } from "@/lib/desk-html";
import { allowedDeskTransitions } from "@/lib/desk-workflow";
import { taskCopy } from "@/lib/task-copy";
import type { TaskDetailOptions, TaskDetailView } from "@/lib/task-detail";
import { ui } from "@/lib/ui";

const TITLE_ID = "task-detail-title";

function DialogShell({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      // An open editor handles Escape first and marks the event.
      if (event.key === "Escape" && !event.defaultPrevented) close.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 p-2 sm:p-4">
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        tabIndex={-1}
        data-testid="task-detail"
        className="mx-auto w-full max-w-6xl rounded-2xl border border-slate-200 bg-page p-4 text-ink shadow-xl outline-none sm:p-6"
      >
        {children}
      </div>
    </div>
  );
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className={ui.secondaryButton} onClick={onClose}>
      {taskCopy.close}
    </button>
  );
}

export function TaskDetailDialog({
  detail,
  options,
  closeHref,
}: {
  detail: TaskDetailView | null;
  options: TaskDetailOptions;
  closeHref: string;
}) {
  const router = useRouter();
  const onClose = () => {
    if (takeTaskOpened()) router.back();
    else router.replace(closeHref, { scroll: false });
  };

  return (
    <DialogShell onClose={onClose}>
      {detail ? (
        <TaskDetail key={detail.id} detail={detail} options={options} onClose={onClose} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p id={TITLE_ID} className="text-sm text-slate-600">
            {boardCopy.taskNotFound}
          </p>
          <CloseButton onClose={onClose} />
        </div>
      )}
    </DialogShell>
  );
}

function TaskDetail({
  detail,
  options,
  onClose,
}: {
  detail: TaskDetailView;
  options: TaskDetailOptions;
  onClose: () => void;
}) {
  const [task, applyOptimistic] = useOptimistic(detail, (current, change: Partial<TaskDetailView>) => ({
    ...current,
    ...change,
  }));
  const [workflowError, setWorkflowError] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const boardHref = `/boards/${task.project.id}`;

  function run(action: () => Promise<BoardActionState>, change: Partial<TaskDetailView> = {}) {
    setError("");
    setWorkflowError("");
    return new Promise<boolean>((resolve) => {
      startTransition(async () => {
        applyOptimistic(change);
        const result = await action();
        if (result.error) setError(result.error);
        resolve(!result.error);
      });
    });
  }

  function save(patch: TaskSidebarPatch, change: Partial<TaskDetailView> = {}) {
    return run(() => updateTaskDetailAction(task.id, patch), change);
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm text-slate-500">
          <Link href="/boards" className="text-accent hover:underline">
            {boardCopy.title}
          </Link>
          <span aria-hidden="true"> / </span>
          <Link href={boardHref} className="text-accent hover:underline">
            {task.project.name}
          </Link>
          <span aria-hidden="true"> / </span>
          {task.key}
        </p>
        <CloseButton onClose={onClose} />
      </div>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-accent" data-testid="task-key">
              {task.key}
            </span>
            <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-medium text-accent">
              {task.project.name}
            </span>
          </div>
          <EditableTitle title={task.title} pending={pending} onSave={(title) => save({ title }, { title })} />
        </div>
        <div className="flex flex-wrap gap-2" data-testid="task-header-badges">
          <BoardStatusBadge status={task.boardStatus} />
          <BoardPriorityBadge priority={task.priority} />
        </div>
      </div>

      <div className="mt-5">
        <WorkflowActionBar
          transitions={allowedDeskTransitions(task.boardStatus)}
          error={workflowError}
          pending={pending}
          onMove={(to) => {
            setError("");
            setWorkflowError("");
            startTransition(async () => {
              applyOptimistic({ boardStatus: to });
              const result = await transitionTaskAction(task.id, to);
              if (result.error) setWorkflowError(result.error);
            });
          }}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0 space-y-6">
          <DescriptionSection
            html={task.detailsHtml}
            pending={pending}
            onSave={(detailsHtml) => save({ detailsHtml }, { detailsHtml })}
          />
          <WebsiteSection
            url={task.websiteUrl}
            pending={pending}
            onSave={(websiteUrl) => save({ websiteUrl }, { websiteUrl: websiteUrl || null })}
          />
          <DeskAttachmentsSection
            basePath={`/api/boards/tasks/${task.id}/attachments`}
            attachments={task.attachments.map((file) => ({
              ...file,
              meta: file.uploadedByName
                ? `${taskCopy.uploadedBy(file.uploadedByName)} · ${file.createdAtLabel}`
                : file.createdAtLabel,
            }))}
          />
          <DeskCommentsThread
            comments={task.comments}
            endpoint={`/api/boards/tasks/${task.id}/comments`}
            publicVisibility="CUSTOMER"
            customerHelper={taskCopy.customerCommentHelper}
            customerSubmitLabel={taskCopy.addCustomerComment}
          />
        </div>
        <TaskDetailSidebar
          task={task}
          options={options}
          pending={pending}
          error={error}
          onSave={save}
          onBacklog={(inBacklog) =>
            void run(
              () => moveBoardTaskAction(task.id, inBacklog ? "backlog" : "board"),
              inBacklog ? { inBacklog } : { inBacklog, boardStatus: "OPEN" },
            )
          }
          onArchive={async () => {
            if (await run(() => archiveBoardTaskAction(task.id))) onClose();
          }}
        />
      </div>
    </div>
  );
}

/** Escape leaves the editor without closing the dialog. */
function cancelOnEscape(cancel: () => void) {
  return (event: React.KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    cancel();
  };
}

const editButton =
  "rounded-md px-2 py-1 text-xs font-semibold text-accent hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";

function EditableTitle({
  title,
  pending,
  onSave,
}: {
  title: string;
  pending: boolean;
  onSave: (title: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <h1 id={TITLE_ID} className="min-w-0 text-2xl font-semibold break-words text-ink">
          {title}
        </h1>
        <button type="button" className={editButton} aria-label={taskCopy.editTitle} onClick={() => setDraft(title)}>
          {taskCopy.edit}
        </button>
      </div>
    );
  }
  return (
    <form
      className="mt-1 flex flex-wrap items-center gap-2"
      onSubmit={async (event) => {
        event.preventDefault();
        if (await onSave(draft)) setDraft(null);
      }}
    >
      <h1 id={TITLE_ID} className="sr-only">
        {title}
      </h1>
      <input
        aria-label={taskCopy.titleLabel}
        className={`${ui.input} min-w-0 flex-1 text-xl font-semibold`}
        value={draft}
        autoFocus
        required
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={cancelOnEscape(() => setDraft(null))}
      />
      <button type="submit" className={ui.primaryButton} disabled={pending}>
        {taskCopy.save}
      </button>
      <button type="button" className={ui.secondaryButton} onClick={() => setDraft(null)}>
        {taskCopy.cancel}
      </button>
    </form>
  );
}

function DescriptionSection({
  html,
  pending,
  onSave,
}: {
  html: string;
  pending: boolean;
  onSave: (html: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-5" aria-label={taskCopy.detailsHeading}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{taskCopy.detailsHeading}</h2>
        {draft === null ? (
          <button
            type="button"
            className={editButton}
            aria-label={taskCopy.editDescription}
            onClick={() => setDraft(html)}
          >
            {taskCopy.edit}
          </button>
        ) : null}
      </div>
      {draft === null ? (
        <div className="mt-3">
          <DeskRichTextView html={html} emptyText={taskCopy.noDescription} />
        </div>
      ) : (
        <div className="mt-3 space-y-3" onKeyDown={cancelOnEscape(() => setDraft(null))}>
          <DeskRichTextEditor value={draft} onChange={setDraft} label={taskCopy.descriptionLabel} />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={ui.primaryButton}
              disabled={pending}
              onClick={async () => {
                if (await onSave(draft)) setDraft(null);
              }}
            >
              {taskCopy.save}
            </button>
            <button type="button" className={ui.secondaryButton} onClick={() => setDraft(null)}>
              {taskCopy.cancel}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function WebsiteSection({
  url,
  pending,
  onSave,
}: {
  url: string | null;
  pending: boolean;
  onSave: (url: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <section className="rounded-xl border border-slate-200 bg-surface p-5" aria-label={taskCopy.websiteHeading}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-ink">{taskCopy.websiteHeading}</h2>
        {draft === null ? (
          <button
            type="button"
            className={editButton}
            aria-label={url ? taskCopy.editWebsite : taskCopy.addWebsite}
            onClick={() => setDraft(url ?? "")}
          >
            {url ? taskCopy.edit : taskCopy.add}
          </button>
        ) : null}
      </div>
      {draft === null ? (
        url && isSafeHttpUrl(url) ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-block text-sm break-all text-accent hover:underline"
          >
            {url}
          </a>
        ) : (
          <p className="mt-2 text-sm text-slate-500">{taskCopy.noWebsite}</p>
        )
      ) : (
        <form
          className="mt-3 flex flex-wrap items-center gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await onSave(draft)) setDraft(null);
          }}
        >
          <input
            type="url"
            aria-label={taskCopy.websiteLabel}
            className={`${ui.input} min-w-0 flex-1`}
            value={draft}
            autoFocus
            placeholder="https://"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={cancelOnEscape(() => setDraft(null))}
          />
          <button type="submit" className={ui.primaryButton} disabled={pending}>
            {taskCopy.save}
          </button>
          <button type="button" className={ui.secondaryButton} onClick={() => setDraft(null)}>
            {taskCopy.cancel}
          </button>
        </form>
      )}
    </section>
  );
}
