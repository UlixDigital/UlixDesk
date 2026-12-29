"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  archiveListAction,
  createBoardAction,
  createCardAction,
  createInboxItemAction,
  createListAction,
  deleteCardAction,
  deleteInboxItemAction,
  inviteMemberAction,
  moveCardAction,
  moveInboxItemAction,
  moveListAction,
  removeMemberAction,
  renameListAction,
  updateBoardAction,
  setCardCompleteAction,
  updateCardAction,
  updateInboxItemAction,
  disconnectGmailAccountAction,
  syncGmailInboxAction,
  updateGmailFilterAction,
} from "@/app/planner/actions";
import { InboxIcon, PlannerIcon, SwitchBoardsIcon } from "@/components/icons";
import { CardDetailModal } from "@/components/planner/card-detail-modal";
import { CreateProjectTaskForm } from "@/components/planner/create-project-task-form";
import { GmailReader } from "@/components/planner/gmail-reader";
import { PlannerHeadlineFields, PlannerDescriptionField, fieldClass, selectClass } from "@/components/planner/planner-fields";
import { cn } from "@/lib/cn";
import { clipCardDescriptionPreview } from "@/lib/planner-card-preview";
import { plannerCopy } from "@/lib/planner-copy";
import { plannerListDisplayTitle } from "@/lib/planner-list-title";
import {
  clampPlannerInboxWidth,
  defaultPlannerPanes,
  parsePlannerInboxWidth,
  parsePlannerPanes,
  plannerInboxWidthStorageKey,
  plannerPaneStorageKey,
  PLANNER_INBOX_WIDTH_DEFAULT,
  type PlannerPaneState,
} from "@/lib/planner-panes";
import type {
  PlannerBoardDetail,
  PlannerCardRecord,
  PlannerInboxRecord,
  PlannerMemberOption,
  PlannerProjectOption,
} from "@/lib/planner";

type BoardSummary = {
  id: string;
  title: string;
  visibility: "private" | "shared";
  background: string;
  createdById: string;
  lastViewedAt: string | null;
};

type BoardView = Omit<PlannerBoardDetail, "lastViewedAt"> & { lastViewedAt: string | null };

type InboxView = Omit<PlannerInboxRecord, "receivedAt"> & { receivedAt: string | null };

type PlannerRunResult = { error: string | null; notice?: string | null; boardId?: string };

type GmailAccountView = {
  id: string;
  email: string;
  domain: string;
  filterMode: "ALL_INBOX" | "PRIMARY" | "STARRED" | "LABEL";
  filterLabel: string | null;
  status: "CONNECTED" | "NEEDS_RECONNECT";
  lastSyncedAt: string | null;
  lastError: string | null;
};

type CardDraft = {
  title: string;
  shortDescription: string;
};

type ListDraft = {
  title: string;
  projectId: string;
};

const emptyDraft: CardDraft = { title: "", shortDescription: "" };
const emptyListDraft: ListDraft = { title: "", projectId: "" };

const headerBtn =
  "rounded-lg bg-[var(--planner-header-btn)] px-2 py-1 text-sm text-[var(--planner-text)] hover:bg-[var(--planner-header-btn-hover)]";
const accentBtn = "rounded-lg bg-[var(--planner-accent)] px-3 py-1.5 text-sm font-semibold text-white";
const paneShell =
  "flex min-h-0 flex-col overflow-hidden rounded-xl border border-[var(--planner-pane-border)] shadow-xl";
const paneHeader =
  "flex h-14 shrink-0 items-center gap-2 border-b border-[var(--planner-pane-header-line)] bg-[var(--planner-pane-header)] px-4";

export function PlannerWorkspace({
  userId,
  board,
  boards,
  recent,
  inbox,
  projects,
  invitees,
  people,
  gmailConfigured,
  gmailAccounts,
  gmailNotice,
}: {
  userId: string;
  board: BoardView | null;
  boards: BoardSummary[];
  recent: BoardSummary[];
  inbox: InboxView[];
  projects: PlannerProjectOption[];
  invitees: PlannerMemberOption[];
  people: Array<{ id: string; name: string }>;
  gmailConfigured: boolean;
  gmailAccounts: GmailAccountView[];
  gmailNotice: string | null;
}) {
  const router = useRouter();
  const [panes, setPanes] = useState<PlannerPaneState>(defaultPlannerPanes);
  const [inboxWidth, setInboxWidth] = useState(PLANNER_INBOX_WIDTH_DEFAULT);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPanes(parsePlannerPanes(window.localStorage.getItem(plannerPaneStorageKey(userId))));
    setInboxWidth(parsePlannerInboxWidth(window.localStorage.getItem(plannerInboxWidthStorageKey(userId))));
  }, [userId]);

  function persistInboxWidth(next: number) {
    const available = panesRef.current?.clientWidth ?? window.innerWidth;
    const width = clampPlannerInboxWidth(next, available);
    setInboxWidth(width);
    window.localStorage.setItem(plannerInboxWidthStorageKey(userId), String(width));
  }

  function persistPanes(next: PlannerPaneState) {
    const safe = !next.inbox && !next.board ? { inbox: false, board: true } : next;
    setPanes(safe);
    window.localStorage.setItem(plannerPaneStorageKey(userId), JSON.stringify(safe));
  }

  async function run<T extends PlannerRunResult>(action: () => Promise<T>): Promise<T> {
    const result = await action();
    if (result.error) {
      setError(result.error);
      return result;
    }
    setError(null);
    if (result.boardId) router.push(`/planner/${result.boardId}`);
    else router.refresh();
    return result;
  }

  return (
    <div
      className="planner-workspace-shell relative flex h-full min-h-[calc(100vh-8rem)] flex-col overflow-hidden md:min-h-0"
      data-testid="planner-workspace"
    >
      {error ? (
        <p className="absolute left-4 top-3 z-30 rounded-lg bg-rose-700 px-3 py-2 text-sm text-white" role="alert">
          {error}
        </p>
      ) : null}
      <div ref={panesRef} className="flex min-h-0 flex-1 items-stretch gap-0 p-2.5 pb-20">
        {panes.inbox ? (
          <InboxPane
            inbox={inbox}
            lists={board?.lists ?? []}
            boardOpen={panes.board}
            width={inboxWidth}
            gmailConfigured={gmailConfigured}
            gmailAccounts={gmailAccounts}
            gmailNotice={gmailNotice}
            onRun={run}
          />
        ) : null}
        {panes.inbox && panes.board ? (
          <PaneResizeHandle
            width={inboxWidth}
            onResize={persistInboxWidth}
          />
        ) : null}
        {panes.board ? (
          <BoardPane
            board={board}
            userId={userId}
            invitees={invitees}
            projects={projects}
            people={people}
            onRun={run}
            onError={setError}
            onCreateBoard={() => setSwitchOpen(true)}
          />
        ) : null}
      </div>
      <PlannerDock
        panes={panes}
        onToggle={(pane) => persistPanes({ ...panes, [pane]: !panes[pane] })}
        onSwitchBoards={() => setSwitchOpen(true)}
      />
      {switchOpen ? (
        <SwitchBoardsModal
          boards={boards}
          recent={recent}
          userId={userId}
          onClose={() => setSwitchOpen(false)}
          onOpen={(id) => {
            setSwitchOpen(false);
            router.push(`/planner/${id}`);
          }}
          onRun={run}
        />
      ) : null}
    </div>
  );
}

function PlannerDock({
  panes,
  onToggle,
  onSwitchBoards,
}: {
  panes: PlannerPaneState;
  onToggle: (pane: "inbox" | "board") => void;
  onSwitchBoards: () => void;
}) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center">
      <div
        className="pointer-events-auto flex items-center gap-1 rounded-2xl border border-[var(--planner-dock-border)] bg-[var(--planner-dock)] px-2 py-1.5 shadow-2xl"
        data-testid="planner-dock"
        role="toolbar"
        aria-label="Planner panes"
      >
        <DockButton
          active={panes.inbox}
          onClick={() => onToggle("inbox")}
          label={plannerCopy.inbox}
          icon={<InboxIcon className="h-4 w-4" />}
        />
        <DockButton
          active={panes.board}
          onClick={() => onToggle("board")}
          label={plannerCopy.board}
          icon={<PlannerIcon className="h-4 w-4" />}
        />
        <span className="mx-1 h-5 w-px bg-[color-mix(in_srgb,var(--planner-muted)_45%,transparent)]" aria-hidden="true" />
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-[var(--planner-dock-idle)] hover:bg-[var(--planner-dock-hover)] hover:text-[var(--planner-text)]"
          onClick={onSwitchBoards}
        >
          <SwitchBoardsIcon className="h-4 w-4" />
          {plannerCopy.switchBoards}
        </button>
      </div>
    </div>
  );
}

function DockButton({
  active,
  onClick,
  label,
  icon,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  icon: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "relative flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium",
        active
          ? "bg-[var(--planner-dock-active)] text-[var(--planner-dock-active-fg)]"
          : "bg-transparent text-[var(--planner-dock-idle)] hover:bg-[var(--planner-dock-hover)] hover:text-[var(--planner-text)]",
      )}
      onClick={onClick}
    >
      {icon}
      {label}
      {active ? (
        <span
          className="absolute bottom-0 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full bg-[#579DFF]"
          aria-hidden="true"
          data-testid={`dock-indicator-${label.toLowerCase()}`}
        />
      ) : null}
    </button>
  );
}

function PaneResizeHandle({
  width,
  onResize,
}: {
  width: number;
  onResize: (width: number) => void;
}) {
  const [dragging, setDragging] = useState(false);

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    setDragging(true);
    const startX = event.clientX;
    const startWidth = width;

    function onMove(moveEvent: PointerEvent) {
      onResize(startWidth + (moveEvent.clientX - startX));
    }
    function onUp(upEvent: PointerEvent) {
      setDragging(false);
      handle.releasePointerCapture(upEvent.pointerId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize Inbox and Board panes"
      aria-valuenow={width}
      tabIndex={0}
      data-testid="planner-pane-resize"
      className="group relative z-10 hidden w-3 shrink-0 cursor-col-resize items-center justify-center md:flex"
      onPointerDown={onPointerDown}
    >
      <span
        className={cn(
          "h-7 w-1 rounded-full bg-[var(--planner-resize)] transition-colors group-hover:bg-[var(--planner-resize-hover)]",
          dragging && "bg-[var(--planner-resize-hover)]",
        )}
      />
    </div>
  );
}

function InboxPane({
  inbox,
  lists,
  boardOpen,
  width,
  gmailConfigured,
  gmailAccounts,
  gmailNotice,
  onRun,
}: {
  inbox: InboxView[];
  lists: BoardView["lists"];
  boardOpen: boolean;
  width: number;
  gmailConfigured: boolean;
  gmailAccounts: GmailAccountView[];
  gmailNotice: string | null;
  onRun: <T extends PlannerRunResult>(action: () => Promise<T>) => Promise<T>;
}) {
  const [composing, setComposing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editing, setEditing] = useState<InboxView | null>(null);
  const [reading, setReading] = useState<InboxView | null>(null);
  const [draft, setDraft] = useState<CardDraft>(emptyDraft);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [syncTarget, setSyncTarget] = useState<string | "all" | null>(null);
  const connected = gmailAccounts.length > 0;

  async function syncInbox(accountId?: string) {
    setSyncing(true);
    setSyncTarget(accountId ?? "all");
    setSyncNote(null);
    const result = await onRun(() => syncGmailInboxAction(accountId));
    setSyncing(false);
    if (!result.error) setSyncNote(result.notice);
    return result;
  }

  return (
    <aside
      className={cn(
        paneShell,
        "bg-[var(--planner-inbox)]",
        boardOpen ? "h-full shrink-0" : "h-full w-full",
      )}
      style={boardOpen ? { width } : undefined}
      data-testid="planner-inbox"
    >
      <div className={cn(paneHeader, "justify-between")} data-testid="planner-inbox-header">
        <h1 className="text-lg font-semibold text-[var(--planner-text)]">{plannerCopy.inbox}</h1>
        <div className="flex items-center gap-1">
          {connected ? (
            <button
              type="button"
              className="rounded-lg px-2 py-1 text-sm text-[var(--planner-muted)] hover:bg-[var(--planner-header-btn)] disabled:opacity-60"
              data-testid="inbox-sync"
              disabled={syncing}
              onClick={() => void syncInbox()}
            >
              {syncing ? plannerCopy.gmailSyncing : plannerCopy.syncNow}
            </button>
          ) : null}
          <button
            type="button"
            className="rounded-lg px-2 py-1 text-sm text-[var(--planner-muted)] hover:bg-[var(--planner-header-btn)]"
            onClick={() => setSettingsOpen(true)}
          >
            {plannerCopy.inboxSettings}
          </button>
        </div>
      </div>
      {syncNote ? (
        <p className="px-4 pt-2 text-xs text-[var(--planner-muted)]" data-testid="inbox-sync-note" role="status">
          {syncNote}
        </p>
      ) : null}
      {gmailNotice === "connected" ? (
        <p className="mx-4 mt-2 mb-2 text-sm text-[var(--planner-muted)]">{plannerCopy.gmailConnected}</p>
      ) : null}
      {gmailNotice === "error" ? (
        <p className="mx-4 mb-2 text-sm text-rose-400" role="alert">
          {plannerCopy.gmailConnectError}
        </p>
      ) : null}
      <div className="min-h-0 max-h-[min(70vh,calc(100vh-16rem))] space-y-2 overflow-y-auto px-3">
        {inbox.length === 0 && !composing ? (
          <p className="px-1 py-4 text-sm text-[var(--planner-muted)]">{plannerCopy.emptyInbox}</p>
        ) : null}
        {inbox.map((item) => {
          const gmail = item.source === "GMAIL";
          return (
            <article
              key={item.id}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData("text/planner-inbox", item.id);
                event.dataTransfer.effectAllowed = "move";
              }}
              className="cursor-pointer rounded-lg border border-[var(--planner-card-border)] bg-[var(--planner-card)] p-3 shadow-sm hover:bg-[var(--planner-card-hover)]"
              data-testid={`inbox-card-${item.id}`}
              onClick={() => {
                if (gmail) {
                  setReading(item);
                  return;
                }
                setEditing(item);
                setDraft({
                  title: item.title,
                  shortDescription: item.shortDescription ?? "",
                });
              }}
            >
              {gmail ? (
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-[var(--planner-muted)]">
                  {item.accountDomain ? (
                    <span className="rounded-full bg-[var(--planner-header-btn)] px-2 py-0.5" data-testid="gmail-domain-badge">
                      {item.accountDomain}
                    </span>
                  ) : null}
                  {item.sender ? <span>{item.sender}</span> : null}
                  {item.receivedAt ? <span>{formatInboxTime(item.receivedAt)}</span> : null}
                </div>
              ) : null}
              <CardFace title={item.title} shortDescription={item.shortDescription} />
              {gmail && item.externalUrl ? (
                <a
                  className="mt-2 inline-block text-xs text-[var(--planner-accent)] hover:underline"
                  href={item.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(event) => event.stopPropagation()}
                >
                  {plannerCopy.openInGmail}
                </a>
              ) : null}
              {lists.length > 0 ? (
                <label className="mt-2 block text-xs text-[var(--planner-muted)]" onClick={(event) => event.stopPropagation()}>
                  {plannerCopy.moveToBoard}
                  <select
                    className={`${selectClass} mt-1`}
                    defaultValue=""
                    onChange={(event) => {
                      const listId = event.target.value;
                      if (listId) void onRun(() => moveInboxItemAction(item.id, listId));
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
              {gmail ? (
                <button
                  type="button"
                  className="mt-2 text-xs text-[var(--planner-muted)] hover:text-[var(--planner-text)]"
                  onClick={(event) => {
                    event.stopPropagation();
                    void onRun(() => deleteInboxItemAction(item.id));
                  }}
                >
                  {plannerCopy.dismiss}
                </button>
              ) : null}
            </article>
          );
        })}
      </div>
      <div className="p-3">
        {composing ? (
          <CardComposer
            draft={draft}
            submitLabel={plannerCopy.addCard}
            onDraft={setDraft}
            onCancel={() => {
              setComposing(false);
              setDraft(emptyDraft);
            }}
            onSubmit={async () => {
              const form = draftForm(draft);
              await onRun(() => createInboxItemAction(form));
              setComposing(false);
              setDraft(emptyDraft);
            }}
          />
        ) : (
          <button
            type="button"
            className="w-full rounded-lg px-3 py-2 text-left text-sm text-[var(--planner-muted)] hover:bg-[var(--planner-header-btn)]"
            onClick={() => {
              setDraft(emptyDraft);
              setComposing(true);
            }}
          >
            + {plannerCopy.addCard}
          </button>
        )}
        <p className="mt-3 text-center text-xs text-[var(--planner-muted)]">{plannerCopy.inboxOnlyYou}</p>
      </div>
      {editing ? (
        <CardEditModal
          title="Edit inbox card"
          draft={draft}
          lists={[]}
          currentListId=""
          onDraft={setDraft}
          onClose={() => setEditing(null)}
          onSave={async () => {
            const form = draftForm(draft);
            form.set("itemId", editing.id);
            await onRun(() => updateInboxItemAction(form));
            setEditing(null);
          }}
          onDelete={async () => {
            await onRun(() => deleteInboxItemAction(editing.id));
            setEditing(null);
          }}
        />
      ) : null}
      {reading?.source === "GMAIL" ? (
        <GmailReader
          item={reading}
          lists={lists}
          onClose={() => setReading(null)}
          onMove={(listId) => {
            const itemId = reading.id;
            setReading(null);
            void onRun(() => moveInboxItemAction(itemId, listId));
          }}
          onDelete={() => {
            const itemId = reading.id;
            setReading(null);
            void onRun(() => deleteInboxItemAction(itemId));
          }}
        />
      ) : null}
      {settingsOpen ? (
        <InboxSettingsModal
          gmailConfigured={gmailConfigured}
          accounts={gmailAccounts}
          syncing={syncing}
          syncNote={syncTarget === "all" ? syncNote : null}
          accountSyncId={syncTarget === "all" ? null : syncTarget}
          accountSyncNote={syncNote}
          onSync={(accountId) => void syncInbox(accountId)}
          onClose={() => setSettingsOpen(false)}
          onRun={onRun}
        />
      ) : null}
    </aside>
  );
}

function GmailAccountSettings({
  account,
  gmailConfigured,
  syncing,
  syncNote,
  onSync,
  onRun,
}: {
  account: GmailAccountView;
  gmailConfigured: boolean;
  syncing: boolean;
  syncNote: string | null;
  onSync: () => void;
  onRun: <T extends PlannerRunResult>(action: () => Promise<T>) => Promise<T>;
}) {
  const [filterMode, setFilterMode] = useState(account.filterMode);
  const [filterLabel, setFilterLabel] = useState(account.filterLabel ?? "");
  const [filterState, setFilterState] = useState<"idle" | "saving" | "saved">("idle");
  useEffect(() => {
    setFilterMode(account.filterMode);
    setFilterLabel(account.filterLabel ?? "");
  }, [account.filterLabel, account.filterMode]);

  async function persistFilter(mode: GmailAccountView["filterMode"], label: string) {
    setFilterState("saving");
    const form = new FormData();
    form.set("accountId", account.id);
    form.set("filterMode", mode);
    if (label) form.set("filterLabel", label);
    const result = await onRun(() => updateGmailFilterAction(form));
    setFilterState(result.error ? "idle" : "saved");
  }

  return (
    <li
      className="rounded-xl border border-[var(--planner-card-border)] bg-[var(--planner-card)] p-3"
      data-testid={`gmail-account-${account.email}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-[var(--planner-text)]">{account.email}</p>
          <p className="text-xs text-[var(--planner-muted)]">
            {account.lastSyncedAt
              ? `${plannerCopy.lastSynced} ${formatInboxTime(account.lastSyncedAt)}`
              : plannerCopy.neverSynced}
          </p>
        </div>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-medium",
            account.status === "NEEDS_RECONNECT"
              ? "bg-rose-700 text-white"
              : "bg-[var(--planner-header-btn)] text-[var(--planner-text)]",
          )}
        >
          {account.status === "NEEDS_RECONNECT" ? plannerCopy.reconnectNeeded : plannerCopy.connected}
        </span>
      </div>
      <label className="mt-2 block text-xs text-[var(--planner-muted)]">
        Filter
        <select
          className={`${selectClass} mt-1`}
          value={filterMode}
          aria-label={`Filter for ${account.email}`}
          onChange={(event) => {
            const next = event.target.value as GmailAccountView["filterMode"];
            setFilterMode(next);
            if (next === "LABEL") {
              setFilterState("idle");
              return;
            }
            void persistFilter(next, "");
          }}
        >
          <option value="ALL_INBOX">{plannerCopy.filterAllInbox}</option>
          <option value="PRIMARY">{plannerCopy.filterPrimary}</option>
          <option value="STARRED">{plannerCopy.filterStarred}</option>
          <option value="LABEL">{plannerCopy.filterLabel}</option>
        </select>
      </label>
      {filterState === "saving" || filterState === "saved" ? (
        <p className="mt-1 text-xs text-[var(--planner-muted)]" data-testid="gmail-filter-status" role="status">
          {filterState === "saving" ? plannerCopy.gmailSaving : plannerCopy.gmailSaved}
        </p>
      ) : null}
      {filterMode === "LABEL" ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void persistFilter("LABEL", filterLabel);
          }}
        >
          <input
            className={fieldClass}
            name="filterLabel"
            value={filterLabel}
            onChange={(event) => {
              setFilterLabel(event.target.value);
              setFilterState("idle");
            }}
            aria-label={plannerCopy.gmailLabel}
            placeholder="To-Do"
          />
          <button type="submit" className={accentBtn} disabled={filterState === "saving"}>
            {filterState === "saving" ? plannerCopy.gmailSaving : plannerCopy.save}
          </button>
        </form>
      ) : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={headerBtn} disabled={syncing} onClick={onSync}>
          {syncing ? plannerCopy.gmailSyncing : plannerCopy.syncNow}
        </button>
        {syncNote ? (
          <span className="text-xs text-[var(--planner-muted)]" data-testid="gmail-sync-note">
            {syncNote}
          </span>
        ) : null}
        {account.status === "NEEDS_RECONNECT" && gmailConfigured ? (
          <a className={accentBtn} href="/api/planner/gmail/connect">
            {plannerCopy.reconnect}
          </a>
        ) : null}
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-sm text-rose-400 hover:bg-[var(--planner-header-btn)]"
          onClick={() => void onRun(() => disconnectGmailAccountAction(account.id))}
        >
          {plannerCopy.disconnect}
        </button>
      </div>
    </li>
  );
}

function formatInboxTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function InboxSettingsModal({
  gmailConfigured,
  accounts,
  syncing,
  syncNote,
  accountSyncId,
  accountSyncNote,
  onSync,
  onClose,
  onRun,
}: {
  gmailConfigured: boolean;
  accounts: GmailAccountView[];
  syncing: boolean;
  syncNote: string | null;
  accountSyncId: string | null;
  accountSyncNote: string | null;
  onSync: (accountId?: string) => void;
  onClose: () => void;
  onRun: <T extends PlannerRunResult>(action: () => Promise<T>) => Promise<T>;
}) {
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="planner-canvas fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" data-testid="inbox-settings">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={plannerCopy.inboxSettings}
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--planner-card-border)] bg-[var(--planner-modal)] p-5 text-[var(--planner-text)] shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[var(--planner-text)]">{plannerCopy.inboxSettings}</h2>
          <button type="button" className="text-sm text-[var(--planner-muted)] hover:text-[var(--planner-text)]" onClick={onClose}>
            {plannerCopy.close}
          </button>
        </div>
        <p className="mb-3 text-sm text-[var(--planner-muted)]">{plannerCopy.connectedSources}</p>
        {accounts.length > 0 ? (
          <div className="mb-3 flex items-center justify-end gap-2">
            {syncNote ? (
              <span className="text-xs text-[var(--planner-muted)]" data-testid="gmail-settings-sync-note">
                {syncNote}
              </span>
            ) : null}
            <button type="button" className={accentBtn} disabled={syncing} onClick={() => onSync()}>
              {syncing ? plannerCopy.gmailSyncing : plannerCopy.syncNow}
            </button>
          </div>
        ) : null}
        <ul className="space-y-3">
          {accounts.map((account) => (
            <GmailAccountSettings
              key={account.id}
              account={account}
              gmailConfigured={gmailConfigured}
              syncing={syncing}
              syncNote={accountSyncId === account.id ? accountSyncNote : null}
              onSync={() => onSync(account.id)}
              onRun={onRun}
            />
          ))}
        </ul>
        <div className="mt-4">
          {gmailConfigured ? (
            <a className={accentBtn} href="/api/planner/gmail/connect">
              {plannerCopy.connectGmail}
            </a>
          ) : (
            <p
              className="rounded-xl bg-[var(--planner-header-btn)] px-3 py-2 text-sm text-[var(--planner-muted)]"
              data-testid="gmail-unconfigured"
            >
              {plannerCopy.gmailNotConfigured}
            </p>
          )}
        </div>
        <p className="mt-4 text-sm text-[var(--planner-muted)]">{plannerCopy.whatsappComing}</p>
      </div>
    </div>,
    document.body,
  );
}

function BoardPane({
  board,
  userId,
  invitees,
  projects,
  people,
  onRun,
  onError,
  onCreateBoard,
}: {
  board: BoardView | null;
  userId: string;
  invitees: PlannerMemberOption[];
  projects: PlannerProjectOption[];
  people: Array<{ id: string; name: string }>;
  onRun: (action: () => Promise<{ error: string | null; boardId?: string }>) => Promise<unknown>;
  onError: (error: string | null) => void;
  onCreateBoard: () => void;
}) {
  const [addingList, setAddingList] = useState(false);
  const [listDraft, setListDraft] = useState<ListDraft>(emptyListDraft);
  const [shareOpen, setShareOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [creatingProjectTask, setCreatingProjectTask] = useState(false);
  const [lists, setLists] = useState(board?.lists ?? []);
  const isCreator = board?.createdById === userId;

  useEffect(() => {
    setLists(board?.lists ?? []);
  }, [board]);

  async function toggleCardComplete(cardId: string, completed: boolean) {
    const previous = lists;
    setLists((current) =>
      current.map((list) => ({
        ...list,
        cards: list.cards.map((card) => (card.id === cardId ? { ...card, completed } : card)),
      })),
    );
    const result = await setCardCompleteAction(cardId, completed);
    if (result.error) {
      setLists(previous);
      onError(result.error);
      return;
    }
    onError(null);
  }

  if (!board) {
    return (
      <section className={cn(paneShell, "planner-board-canvas min-h-0 flex-1 items-center justify-center")} data-testid="planner-board">
        <div className="rounded-2xl bg-[var(--planner-list)] px-6 py-8 text-center shadow-lg">
          <p className="text-[var(--planner-text)]">{plannerCopy.emptyBoards}</p>
          <button type="button" className={cn(accentBtn, "mt-4")} onClick={onCreateBoard}>
            + {plannerCopy.newBoard}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={cn(paneShell, "planner-board-canvas min-h-0 min-w-0 flex-1")} data-testid="planner-board">
      <header className={cn(paneHeader, "flex-wrap")} data-testid="planner-board-header">
        <h1 className="text-lg font-semibold text-[var(--planner-text)]">{board.title}</h1>
        <span className="rounded-full bg-[var(--planner-header-btn)] px-2 py-0.5 text-xs uppercase tracking-wide text-[var(--planner-muted)]">
          {board.visibility === "shared" ? plannerCopy.shared : plannerCopy.private}
        </span>
        {isCreator ? (
          <button type="button" className={headerBtn} onClick={() => setShareOpen((open) => !open)}>
            {plannerCopy.share}
          </button>
        ) : null}
        <button type="button" className={headerBtn} onClick={() => setActionsOpen((open) => !open)}>
          {plannerCopy.boardActions}
        </button>
        <button type="button" className={headerBtn} onClick={() => setCreatingProjectTask(true)}>
          + Project task
        </button>
      </header>
      {creatingProjectTask ? (
        <CreateProjectTaskForm
          projects={projects}
          people={people}
          onClose={() => setCreatingProjectTask(false)}
        />
      ) : null}
      {shareOpen && isCreator ? <SharePanel board={board} invitees={invitees} onRun={onRun} /> : null}
      {actionsOpen ? <RenameBoardForm board={board} onRun={onRun} /> : null}
      <div className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto p-3 pb-2" data-testid="planner-lists">
        {lists.map((list, index) => (
          <ListColumn
            key={list.id}
            list={list}
            index={index}
            listCount={lists.length}
            lists={lists}
            projects={projects}
            people={people}
            onRun={onRun}
            onToggleComplete={toggleCardComplete}
          />
        ))}
        <div className="w-72 shrink-0 self-start">
          {addingList ? (
            <form
              className="rounded-xl bg-[var(--planner-list)] p-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData();
                form.set("boardId", board.id);
                form.set("title", listDraft.title);
                form.set("projectId", listDraft.projectId);
                void onRun(() => createListAction(form)).then(() => {
                  setAddingList(false);
                  setListDraft(emptyListDraft);
                });
              }}
            >
              <PlannerHeadlineFields
                projects={projects}
                projectId={listDraft.projectId}
                headline={listDraft.title}
                onChange={({ projectId, headline }) => setListDraft({ projectId, title: headline })}
              />
              <div className="mt-2 flex gap-2">
                <button type="submit" className={accentBtn}>
                  {plannerCopy.addListSubmit}
                </button>
                <button type="button" className="text-sm text-[var(--planner-muted)]" onClick={() => setAddingList(false)}>
                  {plannerCopy.cancel}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="h-11 w-full rounded-xl bg-[var(--planner-header-btn)] px-3 text-left text-sm text-[var(--planner-text)] hover:bg-[var(--planner-header-btn-hover)]"
              data-testid="planner-add-list"
              onClick={() => {
                setListDraft(emptyListDraft);
                setAddingList(true);
              }}
            >
              + {plannerCopy.addList}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

function SharePanel({
  board,
  invitees,
  onRun,
}: {
  board: BoardView;
  invitees: PlannerMemberOption[];
  onRun: (action: () => Promise<{ error: string | null }>) => Promise<unknown>;
}) {
  const invitedIds = new Set(board.members.map((member) => member.id));
  return (
    <div className="mb-3 rounded-xl bg-[var(--planner-list)] p-3" data-testid="share-panel">
      <div className="mb-2 flex gap-2">
        <button
          type="button"
          className={headerBtn}
          onClick={() => {
            const form = new FormData();
            form.set("boardId", board.id);
            form.set("visibility", board.visibility === "shared" ? "private" : "shared");
            void onRun(() => updateBoardAction(form));
          }}
        >
          {board.visibility === "shared" ? plannerCopy.makePrivate : plannerCopy.makeShared}
        </button>
      </div>
      <ul className="space-y-1 text-sm text-[var(--planner-text)]">
        {board.members.map((member) => (
          <li key={member.id} className="flex items-center justify-between gap-2">
            <span>{member.name}</span>
            <button
              type="button"
              className="text-rose-400"
              onClick={() => {
                const form = new FormData();
                form.set("boardId", board.id);
                form.set("userId", member.id);
                void onRun(() => removeMemberAction(form));
              }}
            >
              {plannerCopy.remove}
            </button>
          </li>
        ))}
      </ul>
      <label className="mt-2 block text-xs text-[var(--planner-muted)]">
        {plannerCopy.invite}
        <select
          className={`${selectClass} mt-1`}
          defaultValue=""
          onChange={(event) => {
            const userId = event.target.value;
            if (!userId) return;
            const form = new FormData();
            form.set("boardId", board.id);
            form.set("userId", userId);
            void onRun(() => inviteMemberAction(form));
            event.target.value = "";
          }}
        >
          <option value="">Choose a teammate</option>
          {invitees
            .filter((person) => !invitedIds.has(person.id))
            .map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
        </select>
      </label>
    </div>
  );
}

function RenameBoardForm({
  board,
  onRun,
}: {
  board: BoardView;
  onRun: (action: () => Promise<{ error: string | null }>) => Promise<unknown>;
}) {
  const [title, setTitle] = useState(board.title);
  return (
    <form
      className="mb-3 flex gap-2 rounded-xl bg-[var(--planner-list)] p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData();
        form.set("boardId", board.id);
        form.set("title", title);
        void onRun(() => updateBoardAction(form));
      }}
    >
      <input className={fieldClass} value={title} onChange={(event) => setTitle(event.target.value)} aria-label={plannerCopy.boardTitle} />
      <button type="submit" className={accentBtn}>
        {plannerCopy.save}
      </button>
    </form>
  );
}

function ListColumn({
  list,
  index,
  listCount,
  lists,
  projects,
  people,
  onRun,
  onToggleComplete,
}: {
  list: BoardView["lists"][number];
  index: number;
  listCount: number;
  lists: BoardView["lists"];
  projects: PlannerProjectOption[];
  people: Array<{ id: string; name: string }>;
  onRun: (action: () => Promise<{ error: string | null }>) => Promise<unknown>;
  onToggleComplete: (cardId: string, completed: boolean) => Promise<void>;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [listDraft, setListDraft] = useState<ListDraft>({
    title: list.title,
    projectId: list.projectId ?? "",
  });
  const displayTitle = plannerListDisplayTitle(list);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<CardDraft>(emptyDraft);
  const [editing, setEditing] = useState<PlannerCardRecord | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [creatingFromCard, setCreatingFromCard] = useState<PlannerCardRecord | null>(null);
  const viewing = list.cards.find((card) => card.id === viewingId);

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const cardId = event.dataTransfer.getData("text/planner-card");
    const inboxId = event.dataTransfer.getData("text/planner-inbox");
    if (cardId) void onRun(() => moveCardAction(cardId, list.id, list.cards.length));
    if (inboxId) void onRun(() => moveInboxItemAction(inboxId, list.id));
  }

  return (
    <section
      className="flex h-fit max-h-full w-72 shrink-0 flex-col self-start overflow-hidden rounded-xl bg-[var(--planner-list)] p-2 shadow-lg"
      data-testid={`planner-list-${list.id}`}
      data-list-title={displayTitle}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2 px-1">
        {renaming ? (
          <form
            className="flex flex-1 flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData();
              form.set("listId", list.id);
              form.set("title", listDraft.title);
              form.set("projectId", listDraft.projectId);
              void onRun(() => renameListAction(form)).then(() => setRenaming(false));
            }}
          >
            <PlannerHeadlineFields
              projects={projects}
              projectId={listDraft.projectId}
              headline={listDraft.title}
              onChange={({ projectId, headline }) => setListDraft({ projectId, title: headline })}
            />
            <button type="submit" className="self-start text-sm text-[var(--planner-text)]">
              {plannerCopy.save}
            </button>
          </form>
        ) : (
          <h2 className="text-sm font-semibold text-[var(--planner-text)]">
            {displayTitle} <span className="text-[var(--planner-muted)]">{list.cards.length}</span>
          </h2>
        )}
        <button
          type="button"
          className="rounded px-2 py-1 text-[var(--planner-muted)] hover:bg-[var(--planner-header-btn)]"
          aria-label={plannerCopy.listMenu}
          onClick={() => setMenuOpen((open) => !open)}
        >
          ...
        </button>
      </div>
      {menuOpen ? (
        <div className="mb-2 shrink-0 space-y-1 rounded-xl bg-[var(--planner-header-btn)] p-2 text-sm text-[var(--planner-text)]">
          <button
            type="button"
            className="block w-full text-left"
            onClick={() => {
              setListDraft({ title: list.title, projectId: list.projectId ?? "" });
              setRenaming(true);
              setMenuOpen(false);
            }}
          >
            {plannerCopy.rename}
          </button>
          <button
            type="button"
            className="block w-full text-left disabled:opacity-40"
            disabled={index === 0}
            onClick={() => void onRun(() => moveListAction(list.id, index - 1))}
          >
            {plannerCopy.moveLeft}
          </button>
          <button
            type="button"
            className="block w-full text-left disabled:opacity-40"
            disabled={index === listCount - 1}
            onClick={() => void onRun(() => moveListAction(list.id, index + 1))}
          >
            {plannerCopy.moveRight}
          </button>
          <button type="button" className="block w-full text-left text-rose-400" onClick={() => void onRun(() => archiveListAction(list.id))}>
            {plannerCopy.archiveList}
          </button>
        </div>
      ) : null}
      <div
        className="min-h-0 max-h-[calc(100vh-16rem)] space-y-2 overflow-y-auto"
        data-testid={`planner-list-cards-${list.id}`}
      >
        {list.cards.map((card, cardIndex) => (
          <article
            key={card.id}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData("text/planner-card", card.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            className={cn(
              "cursor-pointer rounded-lg border border-[var(--planner-card-border)] bg-[var(--planner-card)] p-3 shadow-sm hover:bg-[var(--planner-card-hover)]",
              card.completed && "opacity-90",
            )}
            data-testid={`planner-card-${card.id}`}
            data-completed={card.completed ? "true" : "false"}
            onClick={() => setViewingId(card.id)}
          >
            <CardFace
              title={card.title}
              shortDescription={card.shortDescription}
              completed={card.completed}
              onToggleComplete={() => void onToggleComplete(card.id, !card.completed)}
            />
            <div className="mt-2 flex flex-wrap gap-1" onClick={(event) => event.stopPropagation()}>
              <button
                type="button"
                className="rounded bg-[var(--planner-header-btn)] px-1.5 py-0.5 text-[11px] text-[var(--planner-text)]"
                disabled={cardIndex === 0}
                onClick={() => void onRun(() => moveCardAction(card.id, list.id, cardIndex - 1))}
              >
                {plannerCopy.moveUp}
              </button>
              <button
                type="button"
                className="rounded bg-[var(--planner-header-btn)] px-1.5 py-0.5 text-[11px] text-[var(--planner-text)]"
                disabled={cardIndex === list.cards.length - 1}
                onClick={() => void onRun(() => moveCardAction(card.id, list.id, cardIndex + 1))}
              >
                {plannerCopy.moveDown}
              </button>
            </div>
          </article>
        ))}
      </div>
      {adding ? (
        <div className="mt-2 shrink-0">
          <CardComposer
            draft={draft}
            submitLabel={plannerCopy.addCard}
            onDraft={setDraft}
            onCancel={() => {
              setAdding(false);
              setDraft(emptyDraft);
            }}
            onSubmit={async () => {
              const form = draftForm(draft);
              form.set("listId", list.id);
              await onRun(() => createCardAction(form));
              setAdding(false);
              setDraft(emptyDraft);
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          className="mt-2 shrink-0 rounded-lg px-2 py-2 text-left text-sm text-[var(--planner-muted)] hover:bg-[var(--planner-header-btn)]"
          onClick={() => {
            setDraft(emptyDraft);
            setAdding(true);
          }}
        >
          + {plannerCopy.addCard}
        </button>
      )}
      {viewing ? (
        <CardDetailModal
          card={viewing}
          listTitle={displayTitle}
          onClose={() => setViewingId(null)}
          onToggleComplete={() => void onToggleComplete(viewing.id, !viewing.completed)}
          onEdit={() => {
            setViewingId(null);
            setEditing(viewing);
            setDraft({ title: viewing.title, shortDescription: viewing.shortDescription ?? "" });
          }}
          onDelete={async () => {
            await onRun(() => deleteCardAction(viewing.id));
            setViewingId(null);
          }}
          onCreateProjectTask={() => {
            setCreatingFromCard(viewing);
            setViewingId(null);
          }}
        />
      ) : null}
      {creatingFromCard ? (
        <CreateProjectTaskForm
          projects={projects}
          people={people}
          initialTitle={creatingFromCard.title}
          initialDescription={creatingFromCard.shortDescription ?? ""}
          initialProjectId={creatingFromCard.projectId ?? list.projectId ?? ""}
          onClose={() => setCreatingFromCard(null)}
        />
      ) : null}
      {editing ? (
        <CardEditModal
          title="Edit card"
          draft={draft}
          lists={lists}
          currentListId={list.id}
          cardId={editing.id}
          position={editing.position}
          onDraft={setDraft}
          onClose={() => setEditing(null)}
          onSave={async (listId, position) => {
            const form = draftForm(draft);
            form.set("cardId", editing.id);
            form.set("listId", listId);
            form.set("position", String(position));
            await onRun(() => updateCardAction(form));
            setEditing(null);
          }}
          onDelete={async () => {
            await onRun(() => deleteCardAction(editing.id));
            setEditing(null);
          }}
          onMove={async (toListId, toIndex) => {
            await onRun(() => moveCardAction(editing.id, toListId, toIndex));
            setEditing(null);
          }}
        />
      ) : null}
    </section>
  );
}

function CardFace({
  title,
  shortDescription,
  completed,
  onToggleComplete,
}: {
  title: string;
  shortDescription: string | null;
  completed?: boolean;
  onToggleComplete?: () => void;
}) {
  const done = Boolean(completed);
  return (
    <div className="flex items-start justify-between gap-2">
      <div className="min-w-0 flex-1">
        <h3
          className={cn(
            "break-words text-sm font-semibold [overflow-wrap:anywhere]",
            done ? "text-[var(--planner-muted)] line-through" : "text-[var(--planner-text)]",
          )}
        >
          {title}
        </h3>
        {shortDescription ? (
          <p
            className={cn(
              "mt-1 line-clamp-4 break-words text-xs [overflow-wrap:anywhere]",
              done ? "text-[var(--planner-muted)]/80" : "text-[var(--planner-muted)]",
            )}
            data-testid="card-preview"
          >
            {clipCardDescriptionPreview(shortDescription)}
          </p>
        ) : null}
      </div>
      {onToggleComplete ? (
        <button
          type="button"
          draggable={false}
          aria-label={done ? plannerCopy.markIncomplete : plannerCopy.markComplete}
          aria-pressed={done}
          className={cn(
            "mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-colors",
            done
              ? "border-emerald-500 bg-emerald-500 text-white"
              : "border-[var(--planner-muted)] bg-transparent hover:border-emerald-500 hover:bg-emerald-500/15",
          )}
          onPointerDown={(event) => event.stopPropagation()}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onToggleComplete();
          }}
        >
          {done ? (
            <svg viewBox="0 0 16 16" className="h-3 w-3" aria-hidden="true">
              <path
                d="M3.4 8.3 6.4 11.2 12.6 4.6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : null}
        </button>
      ) : null}
    </div>
  );
}

function CardComposer({
  draft,
  submitLabel,
  onDraft,
  onCancel,
  onSubmit,
}: {
  draft: CardDraft;
  submitLabel: string;
  onDraft: (draft: CardDraft) => void;
  onCancel: () => void;
  onSubmit: () => Promise<void>;
}) {
  return (
    <form
      className="space-y-2 rounded-lg bg-[var(--planner-card)] p-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void onSubmit();
      }}
    >
      <label className="block text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">
        {plannerCopy.title}
        <input
          className={`${fieldClass} mt-1`}
          value={draft.title}
          onChange={(event) => onDraft({ ...draft, title: event.target.value })}
          required
        />
      </label>
      <PlannerDescriptionField
        value={draft.shortDescription}
        onChange={(shortDescription) => onDraft({ ...draft, shortDescription })}
      />
      <div className="flex gap-2">
        <button type="submit" className={accentBtn}>
          {submitLabel}
        </button>
        <button type="button" className="text-sm text-[var(--planner-muted)]" onClick={onCancel}>
          {plannerCopy.cancel}
        </button>
      </div>
    </form>
  );
}

function CardEditModal({
  title,
  draft,
  lists,
  currentListId,
  cardId,
  position,
  onDraft,
  onClose,
  onSave,
  onDelete,
  onMove,
}: {
  title: string;
  draft: CardDraft;
  lists: BoardView["lists"];
  currentListId: string;
  cardId?: string;
  position?: number;
  onDraft: (draft: CardDraft) => void;
  onClose: () => void;
  onSave: (listId: string, position: number) => Promise<void>;
  onDelete: () => Promise<void>;
  onMove?: (listId: string, index: number) => Promise<void>;
}) {
  const [listId, setListId] = useState(currentListId);
  const [cardPosition, setCardPosition] = useState(position ?? 0);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);
  return createPortal(
    <div className="planner-canvas fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" data-testid="card-edit-modal">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--planner-card-border)] bg-[var(--planner-modal)] p-4 text-[var(--planner-text)] shadow-2xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[var(--planner-text)]">{title}</h2>
          <button type="button" className="text-sm text-[var(--planner-muted)] hover:text-[var(--planner-text)]" onClick={onClose}>
            {plannerCopy.close}
          </button>
        </div>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void onSave(listId, cardPosition);
          }}
        >
          <label className="block text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">
            {plannerCopy.title}
            <input
              className={`${fieldClass} mt-1`}
              value={draft.title}
              onChange={(event) => onDraft({ ...draft, title: event.target.value })}
              required
            />
          </label>
          <PlannerDescriptionField
            value={draft.shortDescription}
            onChange={(shortDescription) => onDraft({ ...draft, shortDescription })}
          />
          {lists.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">
                List
                <select className={`${selectClass} mt-1`} value={listId} onChange={(event) => setListId(event.target.value)}>
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {plannerListDisplayTitle(list)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">
                Position
                <input
                  className={`${fieldClass} mt-1`}
                  type="number"
                  min={0}
                  value={cardPosition}
                  onChange={(event) => setCardPosition(Number(event.target.value))}
                />
              </label>
            </div>
          ) : null}
          {onMove && lists.length > 1 ? (
            <label className="block text-xs font-medium uppercase tracking-wide text-[var(--planner-muted)]">
              {plannerCopy.moveToList}
              <select
                className={`${selectClass} mt-1`}
                defaultValue=""
                onChange={(event) => {
                  const next = event.target.value;
                  if (next && cardId) void onMove(next, 0);
                }}
              >
                <option value="">Choose a list</option>
                {lists
                  .filter((list) => list.id !== currentListId)
                  .map((list) => (
                    <option key={list.id} value={list.id}>
                      {plannerListDisplayTitle(list)}
                    </option>
                  ))}
              </select>
            </label>
          ) : null}
          <div className="flex justify-between">
            <button type="button" className="text-sm text-rose-400" onClick={() => void onDelete()}>
              {plannerCopy.delete}
            </button>
            <button type="submit" className={accentBtn}>
              {plannerCopy.save}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

function SwitchBoardsModal({
  boards,
  recent,
  userId,
  onClose,
  onOpen,
  onRun,
}: {
  boards: BoardSummary[];
  recent: BoardSummary[];
  userId: string;
  onClose: () => void;
  onOpen: (id: string) => void;
  onRun: (action: () => Promise<{ error: string | null; boardId?: string }>) => Promise<unknown>;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "mine" | "shared">("all");
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState<"private" | "shared">("private");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const filtered = useMemo(() => {
    return boards.filter((board) => {
      if (query && !board.title.toLowerCase().includes(query.toLowerCase())) return false;
      if (filter === "mine") return board.createdById === userId;
      if (filter === "shared") return board.createdById !== userId;
      return true;
    });
  }, [boards, filter, query, userId]);

  return createPortal(
    <div className="planner-canvas fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4" data-testid="switch-boards-modal">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={plannerCopy.switchBoards}
        className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[var(--planner-card-border)] bg-[var(--planner-modal)] p-5 text-[var(--planner-text)] shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[var(--planner-text)]">{plannerCopy.switchBoards}</h2>
          <button type="button" className="text-sm text-[var(--planner-muted)] hover:text-[var(--planner-text)]" onClick={onClose}>
            {plannerCopy.close}
          </button>
        </div>
        <input
          className={fieldClass}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={plannerCopy.searchBoards}
          aria-label={plannerCopy.searchBoards}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ["all", plannerCopy.allBoards],
              ["mine", plannerCopy.myBoards],
              ["shared", plannerCopy.sharedWithMe],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={cn(
                "rounded-full px-3 py-1 text-sm",
                filter === id
                  ? "bg-[var(--planner-dock-active)] text-[var(--planner-dock-active-fg)]"
                  : "bg-[var(--planner-header-btn)] text-[var(--planner-text)]",
              )}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {recent.length > 0 ? (
          <section className="mt-4">
            <h3 className="mb-2 text-sm font-semibold text-[var(--planner-muted)]">{plannerCopy.recent}</h3>
            <BoardGrid boards={recent} onOpen={onOpen} />
          </section>
        ) : null}
        <section className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[var(--planner-muted)]">{plannerCopy.allBoards}</h3>
            <button type="button" className={accentBtn} onClick={() => setCreating(true)}>
              + {plannerCopy.newBoard}
            </button>
          </div>
          {creating ? (
            <form
              className="mb-3 space-y-2 rounded-xl bg-[var(--planner-header-btn)] p-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData();
                form.set("title", title);
                form.set("visibility", visibility);
                void onRun(() => createBoardAction(form));
              }}
            >
              <input
                className={fieldClass}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={plannerCopy.boardTitle}
                aria-label={plannerCopy.boardTitle}
                required
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  className={cn(
                    "rounded-full px-3 py-1 text-sm",
                    visibility === "private"
                      ? "bg-[var(--planner-dock-active)] text-[var(--planner-dock-active-fg)]"
                      : "bg-[var(--planner-card)] text-[var(--planner-text)]",
                  )}
                  onClick={() => setVisibility("private")}
                >
                  {plannerCopy.private}
                </button>
                <button
                  type="button"
                  className={cn(
                    "rounded-full px-3 py-1 text-sm",
                    visibility === "shared"
                      ? "bg-[var(--planner-dock-active)] text-[var(--planner-dock-active-fg)]"
                      : "bg-[var(--planner-card)] text-[var(--planner-text)]",
                  )}
                  onClick={() => setVisibility("shared")}
                >
                  {plannerCopy.shared}
                </button>
              </div>
              <button type="submit" className={accentBtn}>
                {plannerCopy.createBoard}
              </button>
            </form>
          ) : null}
          <BoardGrid boards={filtered} onOpen={onOpen} />
        </section>
      </div>
    </div>,
    document.body,
  );
}

function BoardGrid({ boards, onOpen }: { boards: BoardSummary[]; onOpen: (id: string) => void }) {
  if (boards.length === 0) return <p className="text-sm text-[var(--planner-muted)]">No boards match.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {boards.map((board) => (
        <button
          key={board.id}
          type="button"
          className="overflow-hidden rounded-xl text-left"
          onClick={() => onOpen(board.id)}
        >
          <span className="planner-board-thumb block h-16" />
          <span className="block bg-[var(--planner-header-btn)] px-3 py-2">
            <span className="block text-sm font-medium text-[var(--planner-text)]">{board.title}</span>
            <span className="text-xs uppercase tracking-wide text-[var(--planner-muted)]">
              {board.visibility === "shared" ? plannerCopy.shared : plannerCopy.private}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}

function draftForm(draft: CardDraft) {
  const form = new FormData();
  form.set("title", draft.title);
  form.set("shortDescription", draft.shortDescription);
  return form;
}
