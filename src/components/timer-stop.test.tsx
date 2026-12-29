/** @vitest-environment happy-dom */
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// React only flushes updates inside act() when this flag is set.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const actions = vi.hoisted(() => ({
  startTimerAction: vi.fn(),
  stopTimerAction: vi.fn(),
  saveTimerNoteAction: vi.fn(),
}));

vi.mock("@/app/timesheets/actions", () => actions);
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) =>
    createElement("a", { href }, children),
}));

import { TimerControls } from "@/components/timer-controls";
import { timeCopy } from "@/lib/time-copy";

const serverNow = Date.parse("2026-10-09T15:00:00.000Z");
const timer = {
  id: "entry-1",
  projectName: "Website",
  clientName: null,
  todoTitle: null,
  startedAt: "2026-10-09T13:00:00.000Z",
};
const stopped = {
  entryId: "entry-1",
  projectName: "Website",
  clientName: null,
  todoTitle: null,
  durationMs: 2 * 60 * 60 * 1000,
  note: "",
};

let root: Root | null = null;

beforeEach(() => {
  vi.useFakeTimers({ now: serverNow, toFake: ["Date", "setInterval", "clearInterval"] });
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  vi.resetAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.body.innerHTML = "";
});

async function render(props: { timer: typeof timer | null; hideIdle?: boolean }) {
  if (!root) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  }
  await act(async () => {
    root?.render(
      createElement(TimerControls, {
        projects: [{ id: "website", name: "Website", clientName: null }],
        serverNow,
        userId: "user-1",
        ...props,
      }),
    );
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function button(name: string) {
  return [...document.querySelectorAll("button")].find((node) => node.textContent === name);
}

function text() {
  return document.body.textContent ?? "";
}

async function click(name: string) {
  const target = button(name);
  if (!target) throw new Error(`No ${name} button in: ${text()}`);
  await act(async () => {
    target.click();
  });
}

async function type(value: string) {
  const area = document.querySelector("textarea");
  if (!area) throw new Error("No note box");
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(area), "value")?.set?.call(area, value);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("header timer Stop", () => {
  it("freezes the time, shows Stopping, and ignores further clicks", async () => {
    const pending = deferred<unknown>();
    actions.stopTimerAction.mockReturnValue(pending.promise);
    await render({ timer });
    expect(text()).toContain("02:00:00");

    await click(timeCopy.stop);
    const stopping = button(timeCopy.stopping);
    expect(stopping?.disabled).toBe(true);
    expect(text()).toContain(timeCopy.stoppingStatus);
    await act(async () => {
      stopping?.click();
      stopping?.form?.requestSubmit();
      vi.advanceTimersByTime(5000);
    });
    expect(text()).toContain("02:00:00");
    expect(actions.stopTimerAction).toHaveBeenCalledTimes(1);
    expect(actions.stopTimerAction.mock.calls[0]![1].get("entryId")).toBe("entry-1");

    await act(async () => pending.resolve({ error: null, warnings: [], stopped }));
    expect(text()).toContain(timeCopy.timerStoppedTitle);
    expect(text()).toContain("02:00:00");
    expect(button(timeCopy.start)).toBeUndefined();
    expect(button(timeCopy.stop)).toBeUndefined();
  });

  it("keeps the running timer and says so when the request never arrives", async () => {
    actions.stopTimerAction.mockRejectedValue(new TypeError("offline"));
    await render({ timer });
    await click(timeCopy.stop);
    expect(text()).toContain(timeCopy.stopUnreachable);
    expect(text()).toContain("02:00:00");
    expect(button(timeCopy.stop)?.disabled).toBe(false);
  });
});

describe("Save and exit", () => {
  async function stopAndType(note: string) {
    actions.stopTimerAction.mockResolvedValue({ error: null, warnings: [], stopped });
    await render({ timer });
    await click(timeCopy.stop);
    await type(note);
  }

  it("keeps the note and time through a failed save and a reload", async () => {
    actions.saveTimerNoteAction.mockRejectedValue(new TypeError("offline"));
    await stopAndType("Fixed the header");
    await click(timeCopy.saveAndExit);

    expect(document.querySelector('[role="alert"]')?.textContent).toBe(timeCopy.noteSaveFailed);
    expect(document.querySelector("textarea")?.value).toBe("Fixed the header");
    expect(text()).toContain("02:00:00");
    expect(button(timeCopy.start)).toBeUndefined();

    act(() => root?.unmount());
    root = null;
    document.body.innerHTML = "";
    await render({ timer: null, hideIdle: true });
    expect(document.querySelector("textarea")?.value).toBe("Fixed the header");
    expect(text()).toContain("02:00:00");
  });

  it("saves once, then brings the Start bar back", async () => {
    const pending = deferred<unknown>();
    actions.saveTimerNoteAction.mockReturnValue(pending.promise);
    await stopAndType("Fixed the header");
    await click(timeCopy.saveAndExit);

    const saving = button(timeCopy.saving);
    expect(saving?.disabled).toBe(true);
    await act(async () => {
      saving?.form?.requestSubmit();
    });
    expect(actions.saveTimerNoteAction).toHaveBeenCalledTimes(1);
    const sent = actions.saveTimerNoteAction.mock.calls[0]![0] as FormData;
    expect([sent.get("entryId"), sent.get("note"), sent.get("baseNote")]).toEqual([
      "entry-1",
      "Fixed the header",
      "",
    ]);

    await act(async () => pending.resolve({ ok: true, durationMs: stopped.durationMs }));
    expect(text()).toContain(`${timeCopy.timerEntrySaved}: 02:00:00 on Website.`);
    expect(document.querySelector("textarea")).toBeNull();
    expect(button(timeCopy.start)).toBeDefined();
    expect(window.localStorage.length).toBe(0);
  });
});
