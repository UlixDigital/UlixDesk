/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeskCommentsThread } from "@/components/desk/desk-comments";
import { deskCopy } from "@/lib/desk-copy";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Pending = {
  body: { body: string; visibility?: string };
  respond: (status: number, payload?: unknown) => Promise<void>;
  drop: () => Promise<void>;
};

let requests: Pending[] = [];
let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  requests = [];
  refresh.mockClear();
  vi.stubGlobal("fetch", (_url: string, init: RequestInit) => {
    return new Promise<Response>((resolve, reject) => {
      const settle = async (run: () => void) => {
        await act(async () => {
          run();
          await new Promise((done) => setTimeout(done, 0));
        });
      };
      requests.push({
        body: JSON.parse(String(init.body)),
        respond: (status, payload = {}) =>
          settle(() => resolve(new Response(JSON.stringify(payload), { status }))),
        drop: () => settle(() => reject(new TypeError("Failed to fetch"))),
      });
    });
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function render(props: Partial<Parameters<typeof DeskCommentsThread>[0]> = {}) {
  await act(async () => {
    root.render(createElement(DeskCommentsThread, { comments: [], endpoint: "/api/comments", ...props }));
  });
}

const textarea = () => container.querySelector("textarea")!;
const submit = () => container.querySelector<HTMLButtonElement>("button[type='submit']")!;
const alerts = () => [...container.querySelectorAll("[role='alert']")].map((node) => node.textContent);

async function openTab(name: string) {
  const tab = [...container.querySelectorAll<HTMLButtonElement>("[role='tab']")].find(
    (button) => button.textContent === name,
  )!;
  await act(async () => tab.click());
}

async function type(value: string) {
  const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  await act(async () => {
    setValue.call(textarea(), value);
    textarea().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function send() {
  await act(async () => submit().click());
}

describe("comment composer drafts", () => {
  it("clears and disables the submitting tab at once, and never shows the note under Customer Comments", async () => {
    await render();
    await type("Secret internal note");
    await send();

    expect(requests.map((request) => request.body)).toEqual([
      { body: "Secret internal note", visibility: "INTERNAL" },
    ]);
    expect(textarea().value).toBe("");
    expect(textarea().disabled).toBe(true);
    expect(submit().disabled).toBe(true);

    await openTab(deskCopy.customerCommentsTab);
    expect(textarea().value).toBe("");
    expect(textarea().disabled).toBe(false);
    expect(submit().disabled).toBe(false);

    await requests[0].respond(201);
    expect(textarea().value).toBe("");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("restores a failed note only to Internal Notes after the user has switched tabs", async () => {
    await render({ publicVisibility: "CUSTOMER" });
    await openTab(deskCopy.customerCommentsTab);
    await type("Customer draft in progress");
    await openTab(deskCopy.internalNotesTab);
    expect(textarea().value).toBe("");
    await type("Secret internal note");
    await send();
    await openTab(deskCopy.customerCommentsTab);

    await requests[0].respond(500, { error: "Server is busy." });
    expect(textarea().value).toBe("Customer draft in progress");
    expect(alerts()).toEqual([deskCopy.commentUnsentOnOtherTab.internal("Server is busy.")]);

    await openTab(deskCopy.internalNotesTab);
    expect(textarea().value).toBe("Secret internal note");
    expect(textarea().disabled).toBe(false);
    expect(alerts()).toEqual(["Server is busy."]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("restores a failed customer comment only to Customer Comments after a network error", async () => {
    await render();
    await openTab(deskCopy.customerCommentsTab);
    await type("We are on it");
    await send();
    expect(requests[0].body).toEqual({ body: "We are on it", visibility: "PUBLIC" });
    await openTab(deskCopy.internalNotesTab);

    await requests[0].drop();
    expect(textarea().value).toBe("");

    await openTab(deskCopy.customerCommentsTab);
    expect(textarea().value).toBe("We are on it");
    expect(alerts()).toEqual([deskCopy.commentSendFailed]);
  });

  it("sends one request per tab while it is in flight", async () => {
    await render();
    await type("Once");
    await send();
    await act(async () => container.querySelector("form")!.requestSubmit());
    expect(requests).toHaveLength(1);
  });

  it("clears the portal reply on submit and restores it if the request fails", async () => {
    await render({ audience: "portal" });
    await type("Thanks");
    await send();
    expect(requests[0].body).toEqual({ body: "Thanks" });
    expect(textarea().value).toBe("");
    expect(textarea().disabled).toBe(true);

    await requests[0].respond(400, { error: "Too long." });
    expect(textarea().value).toBe("Thanks");
    expect(alerts()).toEqual(["Too long."]);
  });
});
