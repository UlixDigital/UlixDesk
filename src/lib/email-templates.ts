/**
 * Branded HTML and plain-text bodies for every email UlixDesk writes.
 * Callers pass plain strings. Everything is escaped here, so no caller builds HTML.
 */

const BRAND = "Ulix Digital";
const SUBJECT_MAX = 200;
const QUOTE_MAX = 4000;

export type EmailContent = { subject: string; text: string; html: string };

type EmailParts = {
  subject: string;
  heading: string;
  paragraphs: string[];
  details?: Array<[label: string, value: string]>;
  quote?: string;
  action?: { label: string; url: string | null };
  note?: string;
};

export function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeMultiline(value: string) {
  return escapeHtml(value).replace(/\r?\n/g, "<br>");
}

export function emailSubject(value: string) {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s{2,}/g, " ").trim().slice(0, SUBJECT_MAX);
}

export function formatEmailDateTime(date: Date, timeZone: string) {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(date);
  return `${formatted} (${timeZone})`;
}

function clip(value: string) {
  return value.length > QUOTE_MAX ? `${value.slice(0, QUOTE_MAX)}…` : value;
}

function brandedHtml(heading: string, inner: string) {
  return [
    '<!doctype html><html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(heading)}</title></head>`,
    '<body style="margin:0;padding:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#1d1d1d;">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f8;padding:24px 12px;"><tr><td align="center">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">',
    `<tr><td style="background:#1f108c;padding:16px 24px;color:#ffffff;font-size:18px;font-weight:bold;">${BRAND}</td></tr>`,
    '<tr><td style="padding:24px;font-size:14px;line-height:1.6;">',
    `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.35;">${escapeHtml(heading)}</h1>`,
    inner,
    "</td></tr>",
    `<tr><td style="padding:16px 24px;border-top:1px solid #e2e8f0;color:#5b6b81;font-size:12px;">Sent by UlixDesk for ${BRAND}.</td></tr>`,
    "</table></td></tr></table></body></html>",
  ].join("");
}

function safeUrl(url: string | null | undefined) {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

function buttonHtml(label: string, url: string) {
  const href = escapeHtml(url);
  return (
    `<p style="margin:20px 0;"><a href="${href}" style="display:inline-block;background:#1151b4;color:#ffffff;text-decoration:none;font-weight:bold;padding:10px 18px;border-radius:8px;">${escapeHtml(label)}</a></p>` +
    `<p style="margin:0 0 12px;font-size:12px;color:#5b6b81;word-break:break-all;">${href}</p>`
  );
}

export function renderEmail(parts: EmailParts): EmailContent {
  const url = safeUrl(parts.action?.url);
  const details = parts.details ?? [];
  const quote = parts.quote?.trim() ? clip(parts.quote.trim()) : "";

  const inner = [
    ...parts.paragraphs.map((line) => `<p style="margin:0 0 12px;">${escapeMultiline(line)}</p>`),
    details.length
      ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 12px;">${details
          .map(
            ([label, value]) =>
              `<tr><td style="padding:2px 16px 2px 0;color:#5b6b81;vertical-align:top;">${escapeHtml(label)}</td><td style="padding:2px 0;">${escapeHtml(value)}</td></tr>`,
          )
          .join("")}</table>`
      : "",
    quote
      ? `<div style="margin:0 0 12px;padding:12px 16px;border-left:3px solid #1151b4;background:#f8fafc;">${escapeMultiline(quote)}</div>`
      : "",
    url ? buttonHtml(parts.action!.label, url) : "",
    parts.note ? `<p style="margin:0;font-size:12px;color:#5b6b81;">${escapeMultiline(parts.note)}</p>` : "",
  ].join("");

  const text = [
    parts.heading,
    "",
    ...parts.paragraphs.flatMap((line) => [line, ""]),
    ...(details.length ? [...details.map(([label, value]) => `${label}: ${value}`), ""] : []),
    ...(quote ? [...quote.split("\n").map((line) => `> ${line}`), ""] : []),
    ...(url ? [`${parts.action!.label}: ${url}`, ""] : []),
    ...(parts.note ? [parts.note, ""] : []),
    `Sent by UlixDesk for ${BRAND}.`,
  ].join("\n");

  return { subject: emailSubject(parts.subject), text, html: brandedHtml(parts.heading, inner) };
}

/** The HTML part for a message a person typed, such as an invoice or quotation email. */
export function typedMessageHtml(input: { subject: string; body: string; actionLabel: string; url: string }) {
  const url = safeUrl(input.url);
  return brandedHtml(
    emailSubject(input.subject),
    `<p style="margin:0 0 12px;">${escapeMultiline(input.body)}</p>${url ? buttonHtml(input.actionLabel, url) : ""}`,
  );
}

export function portalInviteEmail(input: { name: string; url: string; expiresAt: Date; timeZone: string }) {
  return renderEmail({
    subject: "Your Ulix Digital Support Portal invite",
    heading: "You're invited to the Support Portal",
    paragraphs: [
      `Hello ${input.name},`,
      "Choose a password to activate your account. You can then submit requests and follow them.",
    ],
    action: { label: "Activate account", url: input.url },
    note: `This link works once and expires on ${formatEmailDateTime(input.expiresAt, input.timeZone)}.`,
  });
}

export function teamLinkEmail(input: {
  kind: "invite" | "reset";
  name: string;
  url: string;
  expiresAt: Date;
  timeZone: string;
}) {
  const invite = input.kind === "invite";
  return renderEmail({
    subject: invite ? "Set your UlixDesk password" : "Reset your UlixDesk password",
    heading: invite ? "Welcome to UlixDesk" : "Reset your password",
    paragraphs: [
      `Hello ${input.name},`,
      invite
        ? "An account was created for you. Choose a password to sign in."
        : "An owner or admin created a new password link for your account.",
    ],
    action: { label: invite ? "Set password" : "Reset password", url: input.url },
    note: `This link works once and expires on ${formatEmailDateTime(input.expiresAt, input.timeZone)}.`,
  });
}

export function customerCommentEmail(input: {
  name: string;
  ticketKey: string;
  summary: string;
  comment: string;
  author: string;
  url: string | null;
  at: Date;
  timeZone: string;
}) {
  return renderEmail({
    subject: `[${input.ticketKey}] New comment on your request: ${input.summary}`,
    heading: `New comment on ${input.ticketKey}`,
    paragraphs: [`Hello ${input.name},`, `${input.author} replied to your request.`],
    details: [
      ["Request", input.summary],
      ["Sent", formatEmailDateTime(input.at, input.timeZone)],
    ],
    quote: input.comment,
    action: { label: "View request", url: input.url },
    note: "Reply on the Support Portal so it stays with your request.",
  });
}

export function staffTicketEmail(input: {
  kind: "new" | "reply";
  ticketKey: string;
  summary: string;
  customer: string;
  urgency: string | null;
  body: string;
  url: string | null;
  at: Date;
  timeZone: string;
}) {
  const created = input.kind === "new";
  return renderEmail({
    subject: created
      ? `[${input.ticketKey}] New support request: ${input.summary}`
      : `[${input.ticketKey}] Customer reply: ${input.summary}`,
    heading: created ? `New support request ${input.ticketKey}` : `Customer reply on ${input.ticketKey}`,
    paragraphs: [
      created
        ? `${input.customer} submitted a request on the Support Portal.`
        : `${input.customer} replied on the Support Portal.`,
    ],
    details: [
      ["Summary", input.summary],
      ...(input.urgency ? [["Urgency", input.urgency] as [string, string]] : []),
      [created ? "Submitted" : "Replied", formatEmailDateTime(input.at, input.timeZone)],
    ],
    quote: input.body,
    action: { label: "Open ticket", url: input.url },
  });
}

export function testEmail(input: { name: string; at: Date; timeZone: string }) {
  return renderEmail({
    subject: "UlixDesk test email",
    heading: "Email is working",
    paragraphs: [`Hello ${input.name},`, "This test was sent from Settings → Email Notifications."],
    details: [["Sent", formatEmailDateTime(input.at, input.timeZone)]],
  });
}
