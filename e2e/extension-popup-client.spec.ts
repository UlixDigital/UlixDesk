import { createServer, type Server } from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const dist = path.resolve("extension/dist");

type PopupFixture = {
  lastProjectId: string;
  timer: {
    id: string;
    projectId: string;
    projectName: string;
    clientName: string | null;
    startedAt: string;
    billable: boolean;
    note: null;
    source: string;
  } | null;
  installed?: string;
  /** How long ago the server says the latest release shipped. */
  releasedAgoMs?: number;
  cachedOnly?: boolean;
};

const DAY = 24 * 60 * 60 * 1000;
const serverUrl = "http://127.0.0.1:3000";
const downloadUrl = `${serverUrl}/api/extension/download`;

function contentType(file: string) {
  if (file.endsWith(".css")) return "text/css; charset=utf-8";
  if (file.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (file.endsWith(".svg")) return "image/svg+xml";
  return "text/html; charset=utf-8";
}

async function servePopup() {
  const server = createServer(async (request, response) => {
    const pathname = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const relative = pathname === "/" ? "popup.html" : pathname.replace(/^\/+/, "");
    const file = path.resolve(dist, relative);
    if (!file.startsWith(`${dist}${path.sep}`) && file !== dist) {
      response.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(file);
      response.writeHead(200, { "content-type": contentType(file) });
      response.end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Popup server did not bind.");
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

async function openPopup(page: Page, origin: string, fixture: PopupFixture) {
  const release =
    fixture.releasedAgoMs === undefined
      ? null
      : {
          latestVersion: "0.2.0",
          releasedAt: new Date(Date.now() - fixture.releasedAgoMs).toISOString(),
          graceDays: 3,
          downloadUrl: "/api/extension/download",
        };
  const settings = {
    serverUrl,
    token: "ulixdesk_secret",
    refreshToken: "",
    accessExpiresAt: "",
    userName: "Alex Rivera",
    userEmail: "alex@ulix.test",
    lastProjectId: fixture.lastProjectId,
  };
  await page.addInitScript(
    ({ stored, timer, installed, release, cachedOnly }) => {
      if (cachedOnly && release) {
        Object.assign(stored, {
          ulixdeskRelease: {
            ...release,
            serverOrigin: stored.serverUrl,
            downloadUrl: `${stored.serverUrl}${release.downloadUrl}`,
            clockOffsetMs: 0,
          },
        });
      }
      let running = timer;
      const chromeStub = {
        runtime: {
          lastError: undefined,
          getManifest: () => ({ version: installed }),
          getURL: (value: string) => value,
          openOptionsPage: () => undefined,
          sendMessage: (message: { type?: string }, callback?: (result: unknown) => void) => {
            if (message?.type === "ensure-access") callback?.({ ok: true, settings: stored });
            else callback?.({ ok: true });
          },
        },
        permissions: {
          contains: async () => true,
          request: (_request: unknown, callback?: (granted: boolean) => void) => callback?.(true),
        },
        storage: {
          local: {
            get: async () => stored,
            set: async (patch: Record<string, string>) => {
              Object.assign(stored, patch);
            },
          },
        },
      };
      Object.assign(globalThis, { chrome: chromeStub });
      const projects = [
        { id: "internal", name: "Internal", billable: false, client: null },
        {
          id: "website",
          name: "Website",
          billable: true,
          client: { id: "wsi", name: "WSI Web Enhancers" },
        },
      ];
      globalThis.fetch = async (input: RequestInfo | URL) => {
        const url = String(input);
        const json = (body: unknown) =>
          new Response(JSON.stringify(body), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        if (url.endsWith("/api/projects")) return json({ projects });
        if (url.endsWith("/api/timer")) return json({ timer: running });
        if (url.endsWith("/api/timer/stop")) {
          running = null;
          return json({ warnings: [] });
        }
        if (url.includes("/api/extension/session")) {
          return json({ user: { name: stored.userName, email: stored.userEmail } });
        }
        if (url.includes("/api/todos")) return json({ todos: [] });
        if (url.endsWith("/api/extension/version")) {
          if (cachedOnly) throw new TypeError("offline");
          return json({ version: "0.1.0", builtAt: "2026-11-26T00:00:00.000Z", ...release });
        }
        return json({});
      };
    },
    {
      stored: settings,
      timer: fixture.timer,
      installed: fixture.installed ?? "0.1.0",
      release,
      cachedOnly: fixture.cachedOnly ?? false,
    },
  );
  await page.setViewportSize({ width: 400, height: 720 });
  await page.goto(`${origin}/popup.html`);
}

const runningTimer = {
  id: "timer-1",
  projectId: "website",
  projectName: "Website",
  clientName: "WSI Web Enhancers",
  startedAt: "2026-11-26T09:00:00.000Z",
  billable: true,
  note: null,
  source: "timer",
};

test.describe("extension popup", () => {
  let server: Server;
  let origin = "";

  test.beforeAll(async () => {
    const served = await servePopup();
    server = served.server;
    origin = served.origin;
  });

  test.afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  test("updates the client under the project dropdown and hides it when there is none", async ({ page }) => {
    await openPopup(page, origin, { lastProjectId: "website", timer: null });
    await expect(page.locator("#project option")).toHaveText(["Project", "Internal", "Website"]);
    await expect(page.locator("#project option:checked")).toHaveText("Website");
    await expect(page.locator("#project-client")).toHaveText("Website - WSI Web Enhancers");
    await expect(page.locator("#project-client strong")).toHaveText("WSI Web Enhancers");
    expect(
      await page.locator("#project-client strong").evaluate((node) => getComputedStyle(node).fontWeight),
    ).toBe("700");
    await expect(page.getByText("No open to-dos yet.")).toBeVisible();
    const projectBox = await page.locator("#project").boundingBox();
    const clientBox = await page.locator("#project-client").boundingBox();
    expect(projectBox && clientBox && clientBox.y > projectBox.y).toBe(true);

    await page.locator("#project").selectOption({ label: "Internal" });
    await expect(page.locator("#project option:checked")).toHaveText("Internal");
    await expect(page.locator("#project-client")).toHaveCount(0);

    await page.locator("#project").selectOption({ label: "Website" });
    await expect(page.locator("#project option:checked")).toHaveText("Website");
    await expect(page.locator("#project-client")).toHaveText("Website - WSI Web Enhancers");
    await expect(page.locator("#project-client strong")).toHaveText("WSI Web Enhancers");
  });

  test("keeps the client visible when the popup opens onto a running timer", async ({ page }) => {
    await openPopup(page, origin, {
      lastProjectId: "website",
      timer: {
        id: "timer-1",
        projectId: "website",
        projectName: "Website",
        clientName: "WSI Web Enhancers",
        startedAt: "2026-11-26T09:00:00.000Z",
        billable: true,
        note: null,
        source: "timer",
      },
    });
    await expect(page.getByText("A timer is already running.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Website" })).toBeVisible();
    await expect(page.locator("#project-client")).toHaveText("Website - WSI Web Enhancers");
    await expect(page.locator("#project-client strong")).toHaveText("WSI Web Enhancers");
    await expect(page.locator("#project")).toHaveCount(0);
  });

  test("warns during the grace window and keeps the timer usable", async ({ page }) => {
    await openPopup(page, origin, { lastProjectId: "website", timer: null, releasedAgoMs: 60 * 60 * 1000 });
    const banner = page.locator("#update-available");
    await expect(banner).toContainText("Update available (v0.2.0) — please update within 2 days");
    await expect(banner.getByRole("link", { name: "Download update" })).toHaveAttribute("href", downloadUrl);
    await expect(page.getByRole("button", { name: "Start", exact: true })).toBeEnabled();
    await expect(page.locator("#version")).toHaveText("v0.1.0");
    await expect(page.locator("#update-required")).toHaveCount(0);
  });

  test("blocks starting once the grace window has passed", async ({ page }) => {
    await openPopup(page, origin, { lastProjectId: "website", timer: null, releasedAgoMs: 4 * DAY });
    const card = page.locator("#update-required");
    await expect(card).toContainText(
      "Update required — your extension (v0.1.0) is out of date. Install v0.2.0 to continue.",
    );
    await expect(card.getByRole("link", { name: "Download latest version" })).toHaveAttribute("href", downloadUrl);
    await expect(page.locator("#project")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
    await expect(page.locator("#version")).toHaveText("v0.1.0");
  });

  test("still stops a timer that was running when the extension expired", async ({ page }) => {
    await openPopup(page, origin, { lastProjectId: "website", timer: runningTimer, releasedAgoMs: 4 * DAY });
    await expect(page.locator("#update-required")).toBeVisible();
    await expect(page.getByText("Your running timer is safe. Stop it to save your time.")).toBeVisible();
    await page.getByRole("button", { name: "Stop", exact: true }).click();
    await expect(page.getByText("Timer stopped. Your time was saved.")).toBeVisible();
    await expect(page.locator("#update-required")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start", exact: true })).toHaveCount(0);
  });

  test("stays locked from the cached release when the version check fails", async ({ page }) => {
    await openPopup(page, origin, {
      lastProjectId: "website",
      timer: null,
      releasedAgoMs: 4 * DAY,
      cachedOnly: true,
    });
    await expect(page.locator("#update-required")).toBeVisible();
    await expect(page.locator("#project")).toHaveCount(0);
  });

  test("shows only the version when the extension is current", async ({ page }) => {
    await openPopup(page, origin, {
      lastProjectId: "website",
      timer: null,
      installed: "0.2.0.12",
      releasedAgoMs: 4 * DAY,
    });
    await expect(page.locator("#project")).toBeVisible();
    await expect(page.locator("#update-required, #update-available")).toHaveCount(0);
    await expect(page.locator("#version")).toHaveText("v0.2.0");

    await page.goto(`${origin}/options.html`);
    await expect(page.locator("#version")).toHaveText("v0.2.0");
  });
});
