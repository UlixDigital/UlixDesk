import { isSafeHttpUrl } from "@/lib/desk-html";
import { isDeskTicketUrgency, type DeskTicketUrgency } from "@/lib/desk-workflow";
import { validateEmail } from "@/lib/users-validation";

export const DESK_SUMMARY_MAX = 240;
export const DESK_DETAILS_MAX = 50_000;
export const DESK_URL_MAX = 2000;

export type DeskFieldInput = {
  reporterEmail?: unknown;
  customerId?: unknown;
  summary?: unknown;
  websiteUrl?: unknown;
  detailsHtml?: unknown;
  dueDate?: unknown;
  urgency?: unknown;
  assigneeId?: unknown;
};

export type DeskValidatedFields = {
  reporterEmail: string;
  customerId: string | null;
  summary: string;
  websiteUrl: string | null;
  detailsHtml: string | null;
  dueDate: Date | null;
  urgency: DeskTicketUrgency | null;
  assigneeId: string | null;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

export function parseDeskDueDate(value: unknown): { ok: true; date: Date | null } | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, date: null };
  if (typeof value !== "string") return { ok: false, error: "Enter a valid due date." };
  const trimmed = value.trim();
  if (!trimmed) return { ok: true, date: null };
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const date = new Date(`${trimmed}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) return { ok: false, error: "Enter a valid due date." };
    return { ok: true, date };
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return { ok: false, error: "Enter a valid due date." };
  return { ok: true, date: parsed };
}

export function validateDeskCreate(input: DeskFieldInput):
  | { ok: true; fields: DeskValidatedFields }
  | { ok: false; error: string } {
  const email = validateEmail(asString(input.reporterEmail));
  if (!email.ok) return { ok: false, error: email.error };

  const summary = asString(input.summary).replace(/\s+/g, " ").trim();
  if (!summary) return { ok: false, error: "Enter a summary." };
  if (summary.length > DESK_SUMMARY_MAX) return { ok: false, error: "Summary is too long." };

  const websiteRaw = asString(input.websiteUrl).trim();
  let websiteUrl: string | null = null;
  if (websiteRaw) {
    if (websiteRaw.length > DESK_URL_MAX || !isSafeHttpUrl(websiteRaw)) {
      return { ok: false, error: "Enter a valid http or https website URL." };
    }
    websiteUrl = websiteRaw;
  }

  const detailsRaw = typeof input.detailsHtml === "string" ? input.detailsHtml : "";
  if (detailsRaw.length > DESK_DETAILS_MAX) return { ok: false, error: "Details are too long." };

  const due = parseDeskDueDate(input.dueDate);
  if (!due.ok) return due;

  let urgency: DeskTicketUrgency | null = null;
  if (input.urgency != null && input.urgency !== "") {
    if (typeof input.urgency !== "string" || !isDeskTicketUrgency(input.urgency)) {
      return { ok: false, error: "Choose a valid urgency." };
    }
    urgency = input.urgency;
  }

  let assigneeId: string | null = null;
  if (input.assigneeId != null && input.assigneeId !== "") {
    if (typeof input.assigneeId !== "string") return { ok: false, error: "Choose an active team member." };
    assigneeId = input.assigneeId;
  }

  let customerId: string | null = null;
  if (input.customerId != null && input.customerId !== "") {
    if (typeof input.customerId !== "string") return { ok: false, error: "Choose a customer." };
    customerId = input.customerId;
  }

  return {
    ok: true,
    fields: {
      reporterEmail: email.email,
      customerId,
      summary,
      websiteUrl,
      detailsHtml: detailsRaw || null,
      dueDate: due.date,
      urgency,
      assigneeId,
    },
  };
}

export function validateDeskPatch(input: DeskFieldInput):
  | { ok: true; fields: Partial<DeskValidatedFields> }
  | { ok: false; error: string } {
  const fields: Partial<DeskValidatedFields> = {};

  if ("reporterEmail" in input) {
    const email = validateEmail(asString(input.reporterEmail));
    if (!email.ok) return { ok: false, error: email.error };
    fields.reporterEmail = email.email;
  }
  if ("summary" in input) {
    const summary = asString(input.summary).replace(/\s+/g, " ").trim();
    if (!summary) return { ok: false, error: "Enter a summary." };
    if (summary.length > DESK_SUMMARY_MAX) return { ok: false, error: "Summary is too long." };
    fields.summary = summary;
  }
  if ("websiteUrl" in input) {
    const websiteRaw = asString(input.websiteUrl).trim();
    if (!websiteRaw) fields.websiteUrl = null;
    else if (websiteRaw.length > DESK_URL_MAX || !isSafeHttpUrl(websiteRaw)) {
      return { ok: false, error: "Enter a valid http or https website URL." };
    } else fields.websiteUrl = websiteRaw;
  }
  if ("detailsHtml" in input) {
    const detailsRaw = typeof input.detailsHtml === "string" ? input.detailsHtml : "";
    if (detailsRaw.length > DESK_DETAILS_MAX) return { ok: false, error: "Details are too long." };
    fields.detailsHtml = detailsRaw || null;
  }
  if ("dueDate" in input) {
    const due = parseDeskDueDate(input.dueDate);
    if (!due.ok) return due;
    fields.dueDate = due.date;
  }
  if ("urgency" in input) {
    if (input.urgency == null || input.urgency === "") fields.urgency = null;
    else if (typeof input.urgency !== "string" || !isDeskTicketUrgency(input.urgency)) {
      return { ok: false, error: "Choose a valid urgency." };
    } else fields.urgency = input.urgency;
  }
  if ("assigneeId" in input) {
    if (input.assigneeId == null || input.assigneeId === "") fields.assigneeId = null;
    else if (typeof input.assigneeId !== "string") {
      return { ok: false, error: "Choose an active team member." };
    } else fields.assigneeId = input.assigneeId;
  }

  return { ok: true, fields };
}
