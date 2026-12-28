import {
  GMAIL_OAUTH_SCOPES,
  gmailMockEnabled,
  googleOAuthClientId,
  googleOAuthClientSecret,
} from "@/lib/planner-gmail-config";
import { extractGmailBodies, gmailFullMessageUrl, gmailListMessagesUrl } from "@/lib/planner-gmail-message";

export type GmailTokenSet = {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
};

export type GmailListedMessage = {
  id: string;
  threadId: string;
};

export type GmailMessageDetail = {
  id: string;
  threadId: string;
  subject: string;
  snippet: string;
  sender: string;
  receivedAt: Date | null;
  bodyHtml: string;
  bodyText: string;
};

export type GmailProviderError = {
  ok: false;
  revoked: boolean;
  error: string;
};

export type GmailProvider = {
  authorizationUrl(input: { state: string; redirectUri: string }): string;
  exchangeCode(input: { code: string; redirectUri: string }): Promise<{ ok: true; tokens: GmailTokenSet } | GmailProviderError>;
  refreshAccessToken(refreshToken: string): Promise<{ ok: true; tokens: GmailTokenSet } | GmailProviderError>;
  fetchAccountEmail(accessToken: string): Promise<{ ok: true; email: string } | GmailProviderError>;
  listMessages(input: {
    accessToken: string;
    query: string;
  }): Promise<{ ok: true; messages: GmailListedMessage[] } | GmailProviderError>;
  getMessage(input: {
    accessToken: string;
    messageId: string;
  }): Promise<{ ok: true; message: GmailMessageDetail } | GmailProviderError>;
};

let providerOverride: GmailProvider | null = null;

export function setGmailProviderForTests(provider: GmailProvider | null) {
  providerOverride = provider;
}

export function getGmailProvider(): GmailProvider {
  if (providerOverride) return providerOverride;
  if (gmailMockEnabled()) return mockGmailProvider;
  return googleGmailProvider;
}

function revokedError(error: string): GmailProviderError {
  return { ok: false, revoked: true, error };
}

function fail(error: string): GmailProviderError {
  return { ok: false, revoked: false, error };
}

function isRevokedPayload(status: number, body: string) {
  if (status === 401) return true;
  return /invalid_grant/i.test(body);
}

async function readJson(response: Response) {
  const text = await response.text();
  try {
    return { text, json: text ? (JSON.parse(text) as Record<string, unknown>) : {} };
  } catch {
    return { text, json: {} as Record<string, unknown> };
  }
}

function headerValue(headers: Array<{ name?: string; value?: string }> | undefined, name: string) {
  const match = headers?.find((header) => header.name?.toLowerCase() === name.toLowerCase());
  return match?.value?.trim() ?? "";
}

function parseSender(from: string) {
  const trimmed = from.trim();
  if (!trimmed) return "";
  const angled = trimmed.match(/^(.*)<([^>]+)>$/);
  if (angled) {
    const name = angled[1]?.replace(/"/g, "").trim();
    const email = angled[2]?.trim() ?? "";
    return name ? `${name} <${email}>` : email;
  }
  return trimmed;
}

const googleGmailProvider: GmailProvider = {
  authorizationUrl({ state, redirectUri }) {
    const params = new URLSearchParams({
      client_id: googleOAuthClientId(),
      redirect_uri: redirectUri,
      response_type: "code",
      scope: GMAIL_OAUTH_SCOPES,
      access_type: "offline",
      prompt: "consent",
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  },

  async exchangeCode({ code, redirectUri }) {
    const body = new URLSearchParams({
      code,
      client_id: googleOAuthClientId(),
      client_secret: googleOAuthClientSecret(),
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    });
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const parsed = await readJson(response);
    if (!response.ok) {
      return isRevokedPayload(response.status, parsed.text)
        ? revokedError("Google rejected the Gmail sign-in.")
        : fail("Google rejected the Gmail sign-in.");
    }
    const accessToken = typeof parsed.json.access_token === "string" ? parsed.json.access_token : "";
    if (!accessToken) return fail("Google did not return an access token.");
    const refreshToken = typeof parsed.json.refresh_token === "string" ? parsed.json.refresh_token : null;
    const expiresIn = typeof parsed.json.expires_in === "number" ? parsed.json.expires_in : 3600;
    return {
      ok: true,
      tokens: {
        accessToken,
        refreshToken,
        expiresAt: new Date(Date.now() + expiresIn * 1000),
      },
    };
  },

  async refreshAccessToken(refreshToken) {
    const body = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: googleOAuthClientId(),
      client_secret: googleOAuthClientSecret(),
      grant_type: "refresh_token",
    });
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body,
    });
    const parsed = await readJson(response);
    if (!response.ok) {
      return isRevokedPayload(response.status, parsed.text)
        ? revokedError("Gmail needs to be reconnected.")
        : fail("Could not refresh the Gmail access token.");
    }
    const accessToken = typeof parsed.json.access_token === "string" ? parsed.json.access_token : "";
    if (!accessToken) return fail("Google did not return an access token.");
    const expiresIn = typeof parsed.json.expires_in === "number" ? parsed.json.expires_in : 3600;
    return {
      ok: true,
      tokens: {
        accessToken,
        refreshToken,
        expiresAt: new Date(Date.now() + expiresIn * 1000),
      },
    };
  },

  async fetchAccountEmail(accessToken) {
    const response = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const parsed = await readJson(response);
    if (!response.ok) {
      return isRevokedPayload(response.status, parsed.text)
        ? revokedError("Gmail needs to be reconnected.")
        : fail("Could not read the Gmail account email.");
    }
    const email = typeof parsed.json.email === "string" ? parsed.json.email.trim().toLowerCase() : "";
    if (!email) return fail("Google did not return an account email.");
    return { ok: true, email };
  },

  async listMessages({ accessToken, query }) {
    const response = await fetch(gmailListMessagesUrl(query), {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const parsed = await readJson(response);
    if (!response.ok) {
      return isRevokedPayload(response.status, parsed.text)
        ? revokedError("Gmail needs to be reconnected.")
        : fail("Could not list Gmail messages.");
    }
    const messages: GmailListedMessage[] = [];
    const rows = Array.isArray(parsed.json.messages) ? parsed.json.messages : [];
    for (const row of rows) {
      if (messages.length >= 25) break;
      if (!row || typeof row !== "object") continue;
      const id = "id" in row && typeof row.id === "string" ? row.id : "";
      const threadId = "threadId" in row && typeof row.threadId === "string" ? row.threadId : id;
      if (id) messages.push({ id, threadId });
    }
    return { ok: true, messages };
  },

  async getMessage({ accessToken, messageId }) {
    const response = await fetch(gmailFullMessageUrl(messageId), {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    const parsed = await readJson(response);
    if (!response.ok) {
      return isRevokedPayload(response.status, parsed.text)
        ? revokedError("Gmail needs to be reconnected.")
        : fail("Could not read a Gmail message.");
    }
    const payload = parsed.json.payload && typeof parsed.json.payload === "object" ? parsed.json.payload : {};
    const headers =
      "headers" in payload && Array.isArray(payload.headers)
        ? (payload.headers as Array<{ name?: string; value?: string }>)
        : [];
    const internalDate = typeof parsed.json.internalDate === "string" ? Number(parsed.json.internalDate) : NaN;
    const dateHeader = headerValue(headers, "Date");
    const receivedAt = Number.isFinite(internalDate)
      ? new Date(internalDate)
      : dateHeader
        ? new Date(dateHeader)
        : null;
    const bodies = extractGmailBodies(payload);
    const snippet = typeof parsed.json.snippet === "string" ? parsed.json.snippet : "";
    return {
      ok: true,
      message: {
        id: typeof parsed.json.id === "string" ? parsed.json.id : messageId,
        threadId: typeof parsed.json.threadId === "string" ? parsed.json.threadId : messageId,
        subject: headerValue(headers, "Subject"),
        snippet,
        sender: parseSender(headerValue(headers, "From")),
        receivedAt: receivedAt && !Number.isNaN(receivedAt.getTime()) ? receivedAt : null,
        bodyHtml: bodies.html,
        bodyText: bodies.text || snippet,
      },
    };
  },
};

type MockMailboxMessage = Omit<GmailMessageDetail, "bodyHtml" | "bodyText"> & {
  primary: boolean;
  starred: boolean;
  labels: string[];
  bodyHtml?: string;
  bodyText?: string;
};

const mockMailboxes: Record<string, MockMailboxMessage[]> = {
  "anupa@ulixdigital.com": [
    {
      id: "ulix-primary-1",
      threadId: "ulix-thread-1",
      subject: "Ulix launch checklist",
      snippet: "Please review the homepage copy before Friday standup.",
      sender: "Client Team <client@example.com>",
      receivedAt: new Date("2026-12-20T09:15:00.000Z"),
      bodyHtml: [
        "<p>Please review the homepage copy before Friday standup.</p>",
        '<p><a href="https://ulix.example/checklist">Open checklist</a></p>',
        "<script>alert(1)</script>",
        '<img src="x" onerror="alert(1)">',
        '<svg onload="alert(1)"></svg>',
        '<a href="javascript:alert(1)"></a>',
      ].join(""),
      primary: true,
      starred: false,
      labels: ["INBOX"],
    },
    {
      id: "ulix-starred-1",
      threadId: "ulix-thread-2",
      subject: "Starred follow-up",
      snippet: "Keep this starred until the contract is signed.",
      sender: "Ada Admin <ada@ulixdigital.com>",
      receivedAt: new Date("2026-12-21T11:00:00.000Z"),
      primary: true,
      starred: true,
      labels: ["INBOX", "STARRED"],
    },
    {
      id: "ulix-todo-1",
      threadId: "ulix-thread-3",
      subject: "Labelled to-do",
      snippet: "Move this onto the Planner board after review.",
      sender: "Morgan Manager <morgan@ulixdigital.com>",
      receivedAt: new Date("2026-12-22T08:30:00.000Z"),
      primary: false,
      starred: false,
      labels: ["To-Do"],
    },
    {
      id: "ulix-news-1",
      threadId: "ulix-thread-4",
      subject: "Weekly newsletter",
      snippet: "Promotions and updates you can skip.",
      sender: "News <news@example.com>",
      receivedAt: new Date("2026-12-22T07:00:00.000Z"),
      primary: false,
      starred: false,
      labels: ["INBOX"],
    },
  ],
  "anupa@wsiwebenhancers.com": [
    {
      id: "wsi-primary-1",
      threadId: "wsi-thread-1",
      subject: "WSI invoice question",
      snippet: "Can you confirm the December hosting invoice total?",
      sender: "WSI Billing <billing@wsiwebenhancers.com>",
      receivedAt: new Date("2026-12-23T14:05:00.000Z"),
      primary: true,
      starred: false,
      labels: ["INBOX"],
    },
  ],
  "expire@ulix.test": [
    {
      id: "expire-primary-1",
      threadId: "expire-thread-1",
      subject: "Token refresh check",
      snippet: "This message appears after the access token is refreshed.",
      sender: "Ops <ops@ulix.test>",
      receivedAt: new Date("2026-12-24T10:00:00.000Z"),
      primary: true,
      starred: false,
      labels: ["INBOX"],
    },
  ],
  "revoked@ulix.test": [
    {
      id: "revoked-primary-1",
      threadId: "revoked-thread-1",
      subject: "Should not sync",
      snippet: "Revoked grants never import.",
      sender: "Ops <ops@ulix.test>",
      receivedAt: new Date("2026-12-24T10:00:00.000Z"),
      primary: true,
      starred: false,
      labels: ["INBOX"],
    },
  ],
};

function mockEmailFromToken(token: string) {
  const parts = token.split(":");
  return parts[1] ?? "";
}

function mockMailbox(email: string) {
  return mockMailboxes[email] ?? [
    {
      id: `${email}-primary-1`,
      threadId: `${email}-thread-1`,
      subject: `Inbox note for ${email}`,
      snippet: "Deterministic mock Gmail message.",
      sender: `Mock Sender <sender@${email.split("@")[1] ?? "ulix.test"}>`,
      receivedAt: new Date("2026-12-25T12:00:00.000Z"),
      primary: true,
      starred: false,
      labels: ["INBOX"],
    },
  ];
}

function mockDetail(message: MockMailboxMessage): GmailMessageDetail {
  return {
    id: message.id,
    threadId: message.threadId,
    subject: message.subject,
    snippet: message.snippet,
    sender: message.sender,
    receivedAt: message.receivedAt,
    bodyHtml: message.bodyHtml ?? "",
    bodyText: message.bodyText ?? message.snippet,
  };
}

function mockMatches(message: MockMailboxMessage, query: string) {
  if (query === "in:inbox") return message.labels.some((item) => item.toUpperCase() === "INBOX");
  if (query === "is:starred") return message.starred;
  const label = query.match(/^label:"(.*)"$/);
  if (label) {
    const wanted = label[1]?.replace(/\\"/g, '"').replace(/\\\\/g, "\\") ?? "";
    return message.labels.some((item) => item.toLowerCase() === wanted.toLowerCase());
  }
  return message.primary;
}

function mockTokens(email: string, expired: boolean): GmailTokenSet {
  return {
    accessToken: `mock-access:${email}:${expired ? "expired" : "fresh"}`,
    refreshToken: `mock-refresh:${email}`,
    expiresAt: expired ? new Date(Date.now() - 60_000) : new Date(Date.now() + 3600_000),
  };
}

export const mockGmailProvider: GmailProvider = {
  authorizationUrl({ state, redirectUri }) {
    const origin = new URL(redirectUri).origin;
    const params = new URLSearchParams({ state, redirect_uri: redirectUri });
    return `${origin}/api/planner/gmail/mock?${params.toString()}`;
  },

  async exchangeCode({ code }) {
    const email = code.startsWith("mock:") ? code.slice(5).trim().toLowerCase() : "";
    if (!email || !email.includes("@")) return fail("Mock Gmail sign-in was cancelled.");
    return { ok: true, tokens: mockTokens(email, email === "expire@ulix.test") };
  },

  async refreshAccessToken(refreshToken) {
    const email = mockEmailFromToken(refreshToken);
    if (!email) return fail("Could not refresh the Gmail access token.");
    if (email === "revoked@ulix.test") return revokedError("Gmail needs to be reconnected.");
    return { ok: true, tokens: mockTokens(email, false) };
  },

  async fetchAccountEmail(accessToken) {
    const email = mockEmailFromToken(accessToken);
    if (!email) return fail("Could not read the Gmail account email.");
    return { ok: true, email };
  },

  async listMessages({ accessToken, query }) {
    const email = mockEmailFromToken(accessToken);
    if (accessToken.endsWith(":expired")) return { ok: false, revoked: false, error: "expired" };
    if (email === "revoked@ulix.test") return revokedError("Gmail needs to be reconnected.");
    return {
      ok: true,
      messages: mockMailbox(email)
        .filter((message) => mockMatches(message, query))
        .map((message) => ({ id: message.id, threadId: message.threadId })),
    };
  },

  async getMessage({ accessToken, messageId }) {
    const email = mockEmailFromToken(accessToken);
    const message = mockMailbox(email).find((row) => row.id === messageId);
    if (!message) return fail("Could not read a Gmail message.");
    return { ok: true, message: mockDetail(message) };
  },
};
