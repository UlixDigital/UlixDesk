import type { GmailFilterMode } from "@/lib/planner-gmail-config";
import { plannerCopy } from "@/lib/planner-copy";

export const GMAIL_LABEL_MAX = 100;

export function quoteGmailLabel(label: string) {
  const escaped = label.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `label:"${escaped}"`;
}

export function validateGmailFilter(input: {
  filterMode: string;
  filterLabel?: string | null;
}): { ok: true; filterMode: GmailFilterMode; filterLabel: string | null } | { ok: false; error: string } {
  if (input.filterMode === "ALL_INBOX" || input.filterMode === "PRIMARY" || input.filterMode === "STARRED") {
    return { ok: true, filterMode: input.filterMode, filterLabel: null };
  }
  if (input.filterMode !== "LABEL") return { ok: false, error: plannerCopy.gmailFilterInvalid };
  const label = (input.filterLabel ?? "").replace(/\s+/g, " ").trim();
  if (!label) return { ok: false, error: plannerCopy.gmailLabelRequired };
  if (label.length > GMAIL_LABEL_MAX) return { ok: false, error: plannerCopy.gmailLabelTooLong };
  return { ok: true, filterMode: "LABEL", filterLabel: label };
}

export function gmailFilterQuery(filterMode: string, filterLabel?: string | null) {
  if (filterMode === "ALL_INBOX") return "in:inbox";
  if (filterMode === "STARRED") return "is:starred";
  if (filterMode === "LABEL") {
    const validated = validateGmailFilter({ filterMode, filterLabel });
    if (!validated.ok || !validated.filterLabel) return "in:inbox category:primary";
    return quoteGmailLabel(validated.filterLabel);
  }
  return "in:inbox category:primary";
}

export function gmailAccountDomain(email: string) {
  const at = email.lastIndexOf("@");
  if (at < 0 || at === email.length - 1) return email;
  return email.slice(at + 1).toLowerCase();
}

export function gmailOpenUrl(email: string, threadId: string) {
  return `https://mail.google.com/mail/u/?authuser=${encodeURIComponent(email)}#inbox/${encodeURIComponent(threadId)}`;
}

export function truncateGmailSnippet(snippet: string | null | undefined) {
  const cleaned = (snippet ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.length <= 100 ? cleaned : cleaned.slice(0, 100);
}

export function gmailInboxTitle(subject: string | null | undefined) {
  const title = (subject ?? "").replace(/\s+/g, " ").trim() || plannerCopy.gmailNoSubject;
  return title.length <= 200 ? title : title.slice(0, 200);
}
