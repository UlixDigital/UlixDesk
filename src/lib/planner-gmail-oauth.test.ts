import { describe, expect, it } from "vitest";
import { decodeGmailBase64Url, extractGmailBodies, gmailFullMessageUrl, gmailListMessagesUrl } from "@/lib/planner-gmail-message";
import { gmailFilterQuery, quoteGmailLabel, validateGmailFilter } from "@/lib/planner-gmail-query";
import {
  createGmailOAuthNonce,
  signGmailOAuthState,
  verifyGmailOAuthState,
} from "@/lib/planner-gmail-oauth";
import { gmailMockEnabled, gmailSignInConfigured } from "@/lib/planner-gmail-config";

describe("gmail oauth state", () => {
  it("accepts a signed state and rejects tampering or expiry", () => {
    const nonce = createGmailOAuthNonce();
    const state = signGmailOAuthState({ userId: "user-1", nonce, now: 1_000 });
    expect(verifyGmailOAuthState(state, 1_000)?.userId).toBe("user-1");
    expect(verifyGmailOAuthState(`${state}x`, 1_000)).toBeNull();
    expect(verifyGmailOAuthState(state, 1_000 + 11 * 60 * 1000)).toBeNull();
  });
});

describe("gmail filter queries", () => {
  it("builds All Inbox, Primary, Starred, and quoted Label queries", () => {
    expect(gmailFilterQuery("ALL_INBOX")).toBe("in:inbox");
    expect(gmailFilterQuery("PRIMARY")).toBe("in:inbox category:primary");
    expect(gmailFilterQuery("STARRED")).toBe("is:starred");
    expect(gmailListMessagesUrl("in:inbox")).toContain("maxResults=25");
    expect(gmailListMessagesUrl("in:inbox")).toContain("q=in%3Ainbox");
    expect(gmailFullMessageUrl("msg id")).toContain("format=full");
    const html = Buffer.from("<p>Hello</p>").toString("base64url");
    const text = Buffer.from("Hello").toString("base64url");
    expect(
      extractGmailBodies({
        mimeType: "multipart/alternative",
        parts: [
          { mimeType: "text/plain", body: { data: text } },
          { mimeType: "text/html", body: { data: html } },
        ],
      }),
    ).toEqual({ html: "<p>Hello</p>", text: "Hello" });
    expect(decodeGmailBase64Url(html)).toBe("<p>Hello</p>");
    expect(gmailFilterQuery("LABEL", "To-Do")).toBe('label:"To-Do"');
    expect(quoteGmailLabel('Say "hello"')).toBe('label:"Say \\"hello\\""');
    expect(validateGmailFilter({ filterMode: "LABEL", filterLabel: "  " }).ok).toBe(false);
    expect(validateGmailFilter({ filterMode: "LABEL", filterLabel: "To-Do" })).toEqual({
      ok: true,
      filterMode: "LABEL",
      filterLabel: "To-Do",
    });
  });
});

describe("gmail configuration", () => {
  it("treats mock mode as configured in tests and stays quiet when keys are missing", () => {
    expect(gmailMockEnabled()).toBe(true);
    expect(gmailSignInConfigured()).toBe(true);
    const saved = {
      mock: process.env.ULIXDESK_GMAIL_MOCK,
      key: process.env.PLANNER_TOKEN_ENCRYPTION_KEY,
      id: process.env.GOOGLE_OAUTH_CLIENT_ID,
      secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
    };
    delete process.env.ULIXDESK_GMAIL_MOCK;
    delete process.env.PLANNER_TOKEN_ENCRYPTION_KEY;
    delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    expect(gmailSignInConfigured()).toBe(false);
    process.env.ULIXDESK_GMAIL_MOCK = saved.mock;
    process.env.PLANNER_TOKEN_ENCRYPTION_KEY = saved.key;
    if (saved.id === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_ID;
    else process.env.GOOGLE_OAUTH_CLIENT_ID = saved.id;
    if (saved.secret === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_SECRET;
    else process.env.GOOGLE_OAUTH_CLIENT_SECRET = saved.secret;
  });
});
