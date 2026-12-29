/**
 * The popup closes as soon as it loses focus, so anything typed is kept in
 * chrome.storage.local until the server has it.
 */
export const STOPPED_TIMERS_KEY = "ulixdeskStoppedTimers";
export const NOTE_DRAFT_KEY = "ulixdeskNoteDraft";

export type StoppedDraft = {
  /** Server and account the entry belongs to. */
  owner: string;
  entryId: string;
  projectName: string;
  durationMs: number;
  /** The note the server held at Stop. */
  note: string;
  /** What is in the box now. */
  draft: string;
};

export function draftOwner(serverUrl: string, email: string) {
  return `${serverUrl}|${email}`;
}

function isStoppedDraft(value: unknown): value is StoppedDraft {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.owner === "string" &&
    typeof record.entryId === "string" &&
    typeof record.projectName === "string" &&
    typeof record.durationMs === "number" &&
    typeof record.note === "string" &&
    typeof record.draft === "string"
  );
}

async function readAll(): Promise<StoppedDraft[]> {
  const stored = await chrome.storage.local.get([STOPPED_TIMERS_KEY]);
  const value = stored[STOPPED_TIMERS_KEY];
  return Array.isArray(value) ? value.filter(isStoppedDraft) : [];
}

export async function readStoppedDrafts(owner: string) {
  return (await readAll()).filter((draft) => draft.owner === owner);
}

/** Replaces this account's drafts and leaves other accounts' drafts alone. */
export async function writeStoppedDrafts(owner: string, drafts: StoppedDraft[]) {
  const others = (await readAll()).filter((draft) => draft.owner !== owner);
  await chrome.storage.local.set({ [STOPPED_TIMERS_KEY]: [...others, ...drafts] });
}

export async function readNoteDraft(owner: string) {
  const stored = await chrome.storage.local.get([NOTE_DRAFT_KEY]);
  const value = stored[NOTE_DRAFT_KEY] as { owner?: unknown; note?: unknown } | undefined;
  return value?.owner === owner && typeof value.note === "string" ? value.note : "";
}

export async function writeNoteDraft(owner: string, note: string) {
  await chrome.storage.local.set({ [NOTE_DRAFT_KEY]: { owner, note } });
}
