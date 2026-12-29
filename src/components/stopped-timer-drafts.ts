"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { StoppedTimer } from "@/app/timesheets/actions";

/** A stopped timer waiting for Save and exit. `note` is what the server held at Stop. */
export type StoppedDraft = StoppedTimer & { draft: string };

/*
 * Kept in localStorage so typed notes survive a reload, a navigation to another
 * app section, or a closed tab. Other tabs follow through the storage event.
 */
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
let storageBlocked = false;

const storageKey = (userId: string) => `ulixdesk-stopped-timers:${userId}`;

function readRaw(key: string) {
  if (!storageBlocked) {
    try {
      return window.localStorage.getItem(key) ?? "";
    } catch {
      storageBlocked = true;
    }
  }
  return memory.get(key) ?? "";
}

function parse(raw: string): StoppedDraft[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? (value as StoppedDraft[]) : [];
  } catch {
    return [];
  }
}

function update(userId: string, change: (drafts: StoppedDraft[]) => StoppedDraft[]) {
  const key = storageKey(userId);
  const drafts = change(parse(readRaw(key)));
  const raw = drafts.length ? JSON.stringify(drafts) : "";
  memory.set(key, raw);
  try {
    if (raw) window.localStorage.setItem(key, raw);
    else window.localStorage.removeItem(key);
  } catch {
    storageBlocked = true;
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useStoppedDrafts(userId: string) {
  const raw = useSyncExternalStore(
    subscribe,
    () => readRaw(storageKey(userId)),
    () => "",
  );
  return useMemo(() => parse(raw), [raw]);
}

/** Stopping the same timer again keeps what has been typed for it. */
export function addStoppedDraft(userId: string, stopped: StoppedTimer) {
  update(userId, (drafts) =>
    drafts.some((draft) => draft.entryId === stopped.entryId)
      ? drafts
      : [...drafts, { ...stopped, draft: stopped.note }],
  );
}

export function setStoppedDraftNote(userId: string, entryId: string, note: string) {
  update(userId, (drafts) =>
    drafts.map((draft) => (draft.entryId === entryId ? { ...draft, draft: note } : draft)),
  );
}

export function removeStoppedDraft(userId: string, entryId: string) {
  update(userId, (drafts) => drafts.filter((draft) => draft.entryId !== entryId));
}
