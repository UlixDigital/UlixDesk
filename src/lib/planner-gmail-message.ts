/** Gmail API helpers for listing the latest messages and reading a full MIME body. */

export const GMAIL_LIST_MAX_RESULTS = "25";

type GmailPart = {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
};

export function gmailListMessagesUrl(query: string, pageToken = "") {
  const params = new URLSearchParams({ q: query, maxResults: GMAIL_LIST_MAX_RESULTS });
  if (pageToken) params.set("pageToken", pageToken);
  return `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`;
}

export function gmailFullMessageUrl(messageId: string) {
  const params = new URLSearchParams({ format: "full" });
  return `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?${params.toString()}`;
}

export function decodeGmailBase64Url(data: string) {
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, "base64").toString("utf8");
}

export function extractGmailBodies(payload: unknown): { html: string; text: string } {
  const found = { html: "", text: "" };
  walkGmailPart(payload, found);
  return found;
}

function walkGmailPart(node: unknown, found: { html: string; text: string }) {
  if (!node || typeof node !== "object") return;
  const part = node as GmailPart;
  const mime = (part.mimeType ?? "").toLowerCase().split(";")[0]?.trim() ?? "";
  const data = typeof part.body?.data === "string" ? part.body.data : "";
  if (data && mime === "text/html" && !found.html) found.html = decodeGmailBase64Url(data);
  if (data && mime === "text/plain" && !found.text) found.text = decodeGmailBase64Url(data);
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) walkGmailPart(child, found);
  }
}
