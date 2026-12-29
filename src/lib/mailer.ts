/**
 * Shared sender for every UlixDesk notification. It uses the invoice SMTP
 * settings and transport, and it never throws, so a mail problem cannot fail the
 * action that triggered it.
 */
import { after } from "next/server";
import type { EmailFlow, EmailOutcome } from "@/lib/email-copy";
import { emailFlowEnabled } from "@/lib/email-settings";
import type { EmailContent } from "@/lib/email-templates";
import {
  deliverInvoiceMail,
  formatInvoiceFrom,
  invoiceMailCanSend,
  invoiceMailCaptureEnabled,
  readInvoiceSmtpConfig,
} from "@/lib/invoice-mail";

export type SmtpStatus =
  | { state: "configured"; from: string }
  | { state: "capture" }
  | { state: "missing" };

/** Safe to show in the UI: only the From address leaves this function. */
export function smtpStatus(): SmtpStatus {
  const config = readInvoiceSmtpConfig();
  if (config) return { state: "configured", from: config.from };
  return invoiceMailCaptureEnabled() ? { state: "capture" } : { state: "missing" };
}

export function supportInboxAddress() {
  return readInvoiceSmtpConfig()?.from ?? null;
}

function fromHeader() {
  const config = readInvoiceSmtpConfig();
  if (!config) return "UlixDesk <no-reply@localhost>";
  return formatInvoiceFrom({ ...config, fromName: config.fromName || "Ulix Digital" });
}

/**
 * A short code such as "EAUTH 535", or null. SMTP messages can quote addresses
 * and server replies, so only these two fields are ever logged or shown.
 */
function errorCode(error: unknown) {
  const { code, responseCode } = (error ?? {}) as { code?: unknown; responseCode?: unknown };
  const parts = [
    typeof code === "string" && /^[A-Z_]{2,20}$/.test(code) ? code : "",
    typeof responseCode === "number" && responseCode >= 200 && responseCode < 600 ? String(responseCode) : "",
  ].filter(Boolean);
  return parts.join(" ") || null;
}

function logFailure(label: string, error: unknown) {
  console.error(`Email could not be sent (${label}, ${errorCode(error) ?? "error"})`);
}

export type SendResult =
  | { outcome: "sent" | "unconfigured" }
  | { outcome: "failed"; code: string | null };

export async function sendMail(to: string, content: EmailContent): Promise<SendResult> {
  try {
    if (!invoiceMailCanSend()) return { outcome: "unconfigured" };
    // One notification goes to one person. A list in a stored address must not fan out.
    if (/[,;<>]/.test(to)) return { outcome: "failed", code: null };
    await deliverInvoiceMail({ from: fromHeader(), to: [to], cc: [], attachments: [], ...content });
    return { outcome: "sent" };
  } catch (error) {
    logFailure("delivery", error);
    return { outcome: "failed", code: errorCode(error) };
  }
}

/**
 * Sends for one Settings flow. `build` runs only when the flow is on and mail can
 * leave; it returns null when there is nobody to tell.
 */
export async function sendFlowEmail(
  flow: EmailFlow,
  build: () => Promise<{ to: string; content: EmailContent } | null>,
): Promise<EmailOutcome | "skipped"> {
  try {
    if (!(await emailFlowEnabled(flow))) return "paused";
    if (!invoiceMailCanSend()) return "unconfigured";
    const message = await build();
    if (!message) return "skipped";
    return (await sendMail(message.to, message.content)).outcome;
  } catch (error) {
    logFailure(flow, error);
    return "failed";
  }
}

/** Runs after the response has gone out. Outside a request, such as in tests, it runs now. */
export async function afterResponse(task: () => Promise<unknown>) {
  try {
    after(task);
  } catch {
    await task();
  }
}
