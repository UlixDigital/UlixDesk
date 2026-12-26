"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type DragEvent, type FormEvent } from "react";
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
  updateCardAction,
  updateInboxItemAction,
} from "@/app/planner/actions";
import { PlannerHeadlineFields, PlannerShortDescriptionField, fieldClass } from "@/components/planner/planner-fields";
import { cn } from "@/lib/cn";
import { plannerBackground, plannerBackgrounds } from "@/lib/planner-backgrounds";
import { plannerCopy } from "@/lib/planner-copy";
import {
  defaultPlannerPanes,
  parsePlannerPanes,
  plannerPaneStorageKey,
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

type CardDraft = {
  title: string;
  headline: string;
  projectId: string;
  shortDescription: string;
};

const emptyDraft: CardDraft = { title: "", headline: "", projectId: "", shortDescription: "" };

export function PlannerWorkspace({
  userId,
  board,
  boards,
  recent,
  inbox,
  projects,
  invitees,
}: {
  userId: string;
  board: BoardView | null;
  boards: BoardSummary[];
  recent: BoardSummary[];
  inbox: PlannerInboxRecord[];
  projects: PlannerProjectOption[];
  invitees: PlannerMemberOption[];
}) {
  const router = useRouter();
  const [panes, setPanes] = useState<PlannerPaneState>(defaultPlannerPanes);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setPanes(parsePlannerPanes(window.localStorage.getItem(plannerPaneStorageKey(userId))));
  }, [userId]);

  function persistPanes(next: PlannerPaneState) {
    const safe = !next.inbox && !next.board ? { inbox: false, board: true } : next;
    setPanes(safe);
    window.localStorage.setItem(plannerPaneStorageKey(userId), JSON.stringify(safe));
  }

  async function run(action: () => Promise<{ error: string | null; boardId?: string }>) {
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

  const background = plannerBackground(board?.background);

  return (
    <div
      className="relative flex h-full min-h-[calc(100vh-8rem)] flex-col overflow-hidden text-slate-100 md:min-h-0"
      data-testid="planner-workspace"
      style={{ background: panes.board ? background.css : "#0b1020" }}
    >
      {error ? (
        <p className="absolute left-4 top-3 z-30 rounded-lg bg-rose-700 px-3 py-2 text-sm" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex min-h-0 flex-1 gap-3 p-3 pb-20">
        {panes.inbox ? (
          <InboxPane
            inbox={inbox}
            projects={projects}
            lists={board?.lists ?? []}
            boardOpen={panes.board}
            onRun={run}
          />
        ) : null}
        {panes.board ? (
          <BoardPane
            board={board}
            userId={userId}
            invitees={invitees}
            projects={projects}
            onRun={run}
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
        className="pointer-events-auto flex items-center gap-1 rounded-full border border-white/10 bg-[#12182bcc] px-2 py-1.5 shadow-2xl backdrop-blur"
        data-testid="planner-dock"
        role="toolbar"
        aria-label="Planner panes"
      >
        <DockButton active={panes.inbox} onClick={() => onToggle("inbox")} label={plannerCopy.inbox} />
        <DockButton active={panes.board} onClick={() => onToggle("board")} label={plannerCopy.board} />
        <span className="mx-1 h-6 w-px bg-white/15" aria-hidden="true" />
        <button
          type="button"
          className="rounded-full px-3 py-1.5 text-sm font-medium text-slate-200 hover:bg-white/10"
          onClick={onSwitchBoards}
        >
          {plannerCopy.switchBoards}
        </button>
      </div>
    </div>
  );
}

function DockButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={cn(
        "rounded-full px-3 py-1.5 text-sm font-medium",
        active ? "bg-violet-500 text-white" : "text-slate-200 hover:bg-white/10",
      )}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

function InboxPane({
  inbox,
  projects,
  lists,
  boardOpen,
  onRun,
}: {
  inbox: PlannerInboxRecord[];
  projects: PlannerProjectOption[];
  lists: BoardView["lists"];
  boardOpen: boolean;
  onRun: (action: () => Promise<{ error: string | null }>) => Promise<unknown>;
}) {
  const [composing, setComposing] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editing, setEditing] = useState<PlannerInboxRecord | null>(null);
  const [draft, setDraft] = useState<CardDraft>(emptyDraft);

  return (
    <aside
      className={cn(
        "flex min-h-0 flex-col rounded-2xl border border-white/10 bg-[#0a1628]/95 shadow-xl",
        boardOpen ? "w-full max-w-sm shrink-0" : "mx-auto w-full max-w-xl",
      )}
      data-testid="planner-inbox"
    >
      <div className="flex items-center justify-between px-4 py-3">
        <h1 className="text-lg font-semibold">{plannerCopy.inbox}</h1>
        <button
          type="button"
          className="rounded-lg px-2 py-1 text-sm text-slate-300 hover:bg-white/10"
          onClick={() => setSettingsOpen((open) => !open)}
        >
          {plannerCopy.inboxSettings}
        </button>
      </div>
      {settingsOpen ? (
        <p className="mx-4 mb-3 rounded-xl bg-white/5 px-3 py-2 text-sm text-slate-300" data-testid="inbox-settings">
          {plannerCopy.connectedSources}
        </p>
      ) : null}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3">
        {inbox.length === 0 && !composing ? (
          <p className="px-1 py-4 text-sm text-slate-400">{plannerCopy.emptyInbox}</p>
        ) : null}
        {inbox.map((item) => (
          <article
            key={item.id}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData("text/planner-inbox", item.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            className="cursor-pointer rounded-xl bg-[#152238] p-3 shadow"
            data-testid={`inbox-card-${item.id}`}
            onClick={() => {
              setEditing(item);
              setDraft({
                title: item.title,
                headline: item.headline ?? "",
                projectId: item.projectId ?? "",
                shortDescription: item.shortDescription ?? "",
              });
            }}
          >
            <CardFace headline={item.headline} title={item.title} shortDescription={item.shortDescription} />
            {lists.length > 0 ? (
              <label className="mt-2 block text-xs text-slate-400" onClick={(event) => event.stopPropagation()}>
                {plannerCopy.moveToBoard}
                <select
                  className={`${fieldClass} mt-1`}
                  defaultValue=""
                  onChange={(event) => {
                    const listId = event.target.value;
                    if (listId) void onRun(() => moveInboxItemAction(item.id, listId));
                  }}
                >
                  <option value="">Choose a list</option>
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </article>
        ))}
      </div>
      <div className="p-3">
        {composing ? (
          <CardComposer
            draft={draft}
            projects={projects}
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
            className="w-full rounded-xl bg-white/10 px-3 py-2 text-left text-sm hover:bg-white/15"
            onClick={() => {
              setDraft(emptyDraft);
              setComposing(true);
            }}
          >
            + {plannerCopy.addCard}
          </button>
        )}
        <p className="mt-3 text-center text-xs text-slate-500">{plannerCopy.inboxOnlyYou}</p>
      </div>
      {editing ? (
        <CardEditModal
          title="Edit inbox card"
          draft={draft}
          projects={projects}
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
    </aside>
  );
}

function BoardPane({
  board,
  userId,
  invitees,
  projects,
  onRun,
  onCreateBoard,
}: {
  board: BoardView | null;
  userId: string;
  invitees: PlannerMemberOption[];
  projects: PlannerProjectOption[];
  onRun: (action: () => Promise<{ error: string | null; boardId?: string }>) => Promise<unknown>;
  onCreateBoard: () => void;
}) {
  const [addingList, setAddingList] = useState(false);
  const [listTitle, setListTitle] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [backgroundOpen, setBackgroundOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const isCreator = board?.createdById === userId;

  if (!board) {
    return (
      <section className="flex min-h-0 flex-1 items-center justify-center rounded-2xl bg-black/20" data-testid="planner-board">
        <div className="rounded-2xl bg-black/30 px-6 py-8 text-center">
          <p className="text-slate-200">{plannerCopy.emptyBoards}</p>
          <button
            type="button"
            className="mt-4 rounded-lg bg-violet-500 px-4 py-2 text-sm font-semibold"
            onClick={onCreateBoard}
          >
            + {plannerCopy.newBoard}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" data-testid="planner-board">
      <header className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-black/25 px-4 py-3 backdrop-blur">
        <h1 className="text-lg font-semibold">{board.title}</h1>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs uppercase tracking-wide">
          {board.visibility === "shared" ? plannerCopy.shared : plannerCopy.private}
        </span>
        {isCreator ? (
          <button
            type="button"
            className="rounded-lg bg-white/10 px-2 py-1 text-sm hover:bg-white/15"
            onClick={() => setShareOpen((open) => !open)}
          >
            {plannerCopy.share}
          </button>
        ) : null}
        <button
          type="button"
          className="rounded-lg bg-white/10 px-2 py-1 text-sm hover:bg-white/15"
          onClick={() => setBackgroundOpen((open) => !open)}
        >
          {plannerCopy.background}
        </button>
        <button
          type="button"
          className="rounded-lg bg-white/10 px-2 py-1 text-sm hover:bg-white/15"
          onClick={() => setActionsOpen((open) => !open)}
        >
          {plannerCopy.boardActions}
        </button>
      </header>
      {shareOpen && isCreator ? (
        <SharePanel board={board} invitees={invitees} onRun={onRun} />
      ) : null}
      {backgroundOpen ? (
        <div className="mb-3 flex flex-wrap gap-2 rounded-2xl bg-black/25 p-3" data-testid="background-picker">
          {plannerBackgrounds.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={preset.label}
              aria-label={preset.label}
              className={cn(
                "h-10 w-16 rounded-lg border",
                board.background === preset.id ? "border-white" : "border-white/20",
              )}
              style={{ background: preset.css }}
              onClick={() => {
                const form = new FormData();
                form.set("boardId", board.id);
                form.set("background", preset.id);
                void onRun(() => updateBoardAction(form));
              }}
            />
          ))}
        </div>
      ) : null}
      {actionsOpen ? (
        <RenameBoardForm board={board} onRun={onRun} />
      ) : null}
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto pb-2">
        {board.lists.map((list, index) => (
          <ListColumn
            key={list.id}
            list={list}
            index={index}
            listCount={board.lists.length}
            lists={board.lists}
            projects={projects}
            onRun={onRun}
          />
        ))}
        <div className="w-72 shrink-0">
          {addingList ? (
            <form
              className="rounded-2xl bg-black/30 p-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData();
                form.set("boardId", board.id);
                form.set("title", listTitle);
                void onRun(() => createListAction(form)).then(() => {
                  setAddingList(false);
                  setListTitle("");
                });
              }}
            >
              <input
                className={fieldClass}
                value={listTitle}
                onChange={(event) => setListTitle(event.target.value)}
                placeholder="List title"
                aria-label="List title"
              />
              <div className="mt-2 flex gap-2">
                <button type="submit" className="rounded-lg bg-violet-500 px-3 py-1.5 text-sm">
                  {plannerCopy.addListSubmit}
                </button>
                <button type="button" className="text-sm text-slate-300" onClick={() => setAddingList(false)}>
                  {plannerCopy.cancel}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="w-full rounded-2xl bg-white/15 px-3 py-3 text-left text-sm hover:bg-white/20"
              onClick={() => setAddingList(true)}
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
    <div className="mb-3 rounded-2xl bg-black/30 p-3" data-testid="share-panel">
      <div className="mb-2 flex gap-2">
        <button
          type="button"
          className="rounded-lg bg-white/10 px-2 py-1 text-sm"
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
      <ul className="space-y-1 text-sm">
        {board.members.map((member) => (
          <li key={member.id} className="flex items-center justify-between gap-2">
            <span>{member.name}</span>
            <button
              type="button"
              className="text-rose-300"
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
      <label className="mt-2 block text-xs text-slate-400">
        {plannerCopy.invite}
        <select
          className={`${fieldClass} mt-1`}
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
      className="mb-3 flex gap-2 rounded-2xl bg-black/30 p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData();
        form.set("boardId", board.id);
        form.set("title", title);
        void onRun(() => updateBoardAction(form));
      }}
    >
      <input className={fieldClass} value={title} onChange={(event) => setTitle(event.target.value)} aria-label={plannerCopy.boardTitle} />
      <button type="submit" className="rounded-lg bg-violet-500 px-3 py-1.5 text-sm">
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
  onRun,
}: {
  list: BoardView["lists"][number];
  index: number;
  listCount: number;
  lists: BoardView["lists"];
  projects: PlannerProjectOption[];
  onRun: (action: () => Promise<{ error: string | null }>) => Promise<unknown>;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState(list.title);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<CardDraft>(emptyDraft);
  const [editing, setEditing] = useState<PlannerCardRecord | null>(null);

  function onDrop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const cardId = event.dataTransfer.getData("text/planner-card");
    const inboxId = event.dataTransfer.getData("text/planner-inbox");
    if (cardId) void onRun(() => moveCardAction(cardId, list.id, list.cards.length));
    if (inboxId) void onRun(() => moveInboxItemAction(inboxId, list.id));
  }

  return (
    <section
      className="flex w-72 shrink-0 flex-col rounded-2xl bg-[#0f172acc] p-2 shadow-lg backdrop-blur"
      data-testid={`planner-list-${list.id}`}
      data-list-title={list.title}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
    >
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        {renaming ? (
          <form
            className="flex flex-1 gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData();
              form.set("listId", list.id);
              form.set("title", title);
              void onRun(() => renameListAction(form)).then(() => setRenaming(false));
            }}
          >
            <input className={fieldClass} value={title} onChange={(event) => setTitle(event.target.value)} aria-label="Rename list" />
            <button type="submit" className="text-sm">
              {plannerCopy.save}
            </button>
          </form>
        ) : (
          <h2 className="text-sm font-semibold">
            {list.title} <span className="text-slate-400">{list.cards.length}</span>
          </h2>
        )}
        <button
          type="button"
          className="rounded px-2 py-1 text-slate-300 hover:bg-white/10"
          aria-label={plannerCopy.listMenu}
          onClick={() => setMenuOpen((open) => !open)}
        >
          ...
        </button>
      </div>
      {menuOpen ? (
        <div className="mb-2 space-y-1 rounded-xl bg-black/30 p-2 text-sm">
          <button type="button" className="block w-full text-left" onClick={() => { setRenaming(true); setMenuOpen(false); }}>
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
          <button type="button" className="block w-full text-left text-rose-300" onClick={() => void onRun(() => archiveListAction(list.id))}>
            {plannerCopy.archiveList}
          </button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {list.cards.map((card, cardIndex) => (
          <article
            key={card.id}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData("text/planner-card", card.id);
              event.dataTransfer.effectAllowed = "move";
            }}
            className="cursor-pointer rounded-xl bg-[#1b2438] p-3 shadow"
            data-testid={`planner-card-${card.id}`}
            onClick={() => {
              setEditing(card);
              setDraft({
                title: card.title,
                headline: card.headline ?? "",
                projectId: card.projectId ?? "",
                shortDescription: card.shortDescription ?? "",
              });
            }}
          >
            <CardFace headline={card.headline} title={card.title} shortDescription={card.shortDescription} />
            <div className="mt-2 flex flex-wrap gap-1" onClick={(event) => event.stopPropagation()}>
              <button
                type="button"
                className="rounded bg-white/10 px-1.5 py-0.5 text-[11px]"
                disabled={cardIndex === 0}
                onClick={() => void onRun(() => moveCardAction(card.id, list.id, cardIndex - 1))}
              >
                {plannerCopy.moveUp}
              </button>
              <button
                type="button"
                className="rounded bg-white/10 px-1.5 py-0.5 text-[11px]"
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
        <div className="mt-2">
          <CardComposer
            draft={draft}
            projects={projects}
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
          className="mt-2 rounded-xl px-2 py-2 text-left text-sm text-slate-300 hover:bg-white/10"
          onClick={() => {
            setDraft(emptyDraft);
            setAdding(true);
          }}
        >
          + {plannerCopy.addCard}
        </button>
      )}
      {editing ? (
        <CardEditModal
          title="Edit card"
          draft={draft}
          projects={projects}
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
  headline,
  title,
  shortDescription,
}: {
  headline: string | null;
  title: string;
  shortDescription: string | null;
}) {
  return (
    <>
      {headline ? (
        <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-violet-300">{headline}</p>
      ) : null}
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      {shortDescription ? <p className="mt-1 text-xs text-slate-300">{shortDescription}</p> : null}
    </>
  );
}

function CardComposer({
  draft,
  projects,
  submitLabel,
  onDraft,
  onCancel,
  onSubmit,
}: {
  draft: CardDraft;
  projects: PlannerProjectOption[];
  submitLabel: string;
  onDraft: (draft: CardDraft) => void;
  onCancel: () => void;
  onSubmit: () => Promise<void>;
}) {
  return (
    <form
      className="space-y-2 rounded-xl bg-[#12182b] p-3"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        void onSubmit();
      }}
    >
      <PlannerHeadlineFields
        projects={projects}
        projectId={draft.projectId}
        headline={draft.headline}
        onChange={({ projectId, headline }) => onDraft({ ...draft, projectId, headline })}
      />
      <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
        {plannerCopy.title}
        <input
          className={`${fieldClass} mt-1`}
          value={draft.title}
          onChange={(event) => onDraft({ ...draft, title: event.target.value })}
          required
        />
      </label>
      <PlannerShortDescriptionField
        value={draft.shortDescription}
        onChange={(shortDescription) => onDraft({ ...draft, shortDescription })}
      />
      <div className="flex gap-2">
        <button type="submit" className="rounded-lg bg-violet-500 px-3 py-1.5 text-sm">
          {submitLabel}
        </button>
        <button type="button" className="text-sm text-slate-300" onClick={onCancel}>
          {plannerCopy.cancel}
        </button>
      </div>
    </form>
  );
}

function CardEditModal({
  title,
  draft,
  projects,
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
  projects: PlannerProjectOption[];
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
    <div className="planner-canvas fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 text-slate-100" data-testid="card-edit-modal">
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-lg rounded-2xl bg-[#10182a] p-4 text-slate-100 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button type="button" className="text-sm text-slate-200 hover:text-white" onClick={onClose}>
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
          <PlannerHeadlineFields
            projects={projects}
            projectId={draft.projectId}
            headline={draft.headline}
            onChange={({ projectId, headline }) => onDraft({ ...draft, projectId, headline })}
          />
          <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
            {plannerCopy.title}
            <input
              className={`${fieldClass} mt-1`}
              value={draft.title}
              onChange={(event) => onDraft({ ...draft, title: event.target.value })}
              required
            />
          </label>
          <PlannerShortDescriptionField
            value={draft.shortDescription}
            onChange={(shortDescription) => onDraft({ ...draft, shortDescription })}
          />
          {lists.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
                List
                <select className={`${fieldClass} mt-1`} value={listId} onChange={(event) => setListId(event.target.value)}>
                  {lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.title}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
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
            <label className="block text-xs font-medium uppercase tracking-wide text-slate-400">
              {plannerCopy.moveToList}
              <select
                className={`${fieldClass} mt-1`}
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
                      {list.title}
                    </option>
                  ))}
              </select>
            </label>
          ) : null}
          <div className="flex justify-between">
            <button type="button" className="text-sm text-rose-300" onClick={() => void onDelete()}>
              {plannerCopy.delete}
            </button>
            <button type="submit" className="rounded-lg bg-violet-500 px-3 py-1.5 text-sm">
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
  const [background, setBackground] = useState("indigo-magenta");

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
    <div className="planner-canvas fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 text-slate-100" data-testid="switch-boards-modal">
      <div role="dialog" aria-modal="true" aria-label={plannerCopy.switchBoards} className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[#10182a] p-5 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">{plannerCopy.switchBoards}</h2>
          <button type="button" className="text-sm text-slate-200 hover:text-white" onClick={onClose}>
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
                filter === id ? "bg-violet-500 text-white" : "bg-white/10 text-slate-100",
              )}
              onClick={() => setFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
        {recent.length > 0 ? (
          <section className="mt-4">
            <h3 className="mb-2 text-sm font-semibold text-slate-300">{plannerCopy.recent}</h3>
            <BoardGrid boards={recent} onOpen={onOpen} />
          </section>
        ) : null}
        <section className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-300">{plannerCopy.allBoards}</h3>
            <button type="button" className="rounded-lg bg-violet-500 px-3 py-1.5 text-sm" onClick={() => setCreating(true)}>
              + {plannerCopy.newBoard}
            </button>
          </div>
          {creating ? (
            <form
              className="mb-3 space-y-2 rounded-xl bg-white/5 p-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData();
                form.set("title", title);
                form.set("visibility", visibility);
                form.set("background", background);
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
                  className={cn("rounded-full px-3 py-1 text-sm", visibility === "private" ? "bg-violet-500" : "bg-white/10")}
                  onClick={() => setVisibility("private")}
                >
                  {plannerCopy.private}
                </button>
                <button
                  type="button"
                  className={cn("rounded-full px-3 py-1 text-sm", visibility === "shared" ? "bg-violet-500" : "bg-white/10")}
                  onClick={() => setVisibility("shared")}
                >
                  {plannerCopy.shared}
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {plannerBackgrounds.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={preset.label}
                    className={cn("h-8 w-12 rounded border", background === preset.id ? "border-white" : "border-white/20")}
                    style={{ background: preset.css }}
                    onClick={() => setBackground(preset.id)}
                  />
                ))}
              </div>
              <button type="submit" className="rounded-lg bg-violet-500 px-3 py-1.5 text-sm">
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
  if (boards.length === 0) return <p className="text-sm text-slate-400">No boards match.</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {boards.map((board) => (
        <button
          key={board.id}
          type="button"
          className="overflow-hidden rounded-xl text-left"
          onClick={() => onOpen(board.id)}
        >
          <span className="block h-16" style={{ background: plannerBackground(board.background).css }} />
          <span className="block bg-white/5 px-3 py-2">
            <span className="block text-sm font-medium text-white">{board.title}</span>
            <span className="text-xs uppercase tracking-wide text-slate-400">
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
  form.set("headline", draft.headline);
  form.set("projectId", draft.projectId);
  form.set("shortDescription", draft.shortDescription);
  return form;
}
