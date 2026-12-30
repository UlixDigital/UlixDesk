import { prisma } from "@/lib/db";
import { deskHtmlToText, sanitizeDeskHtml } from "@/lib/desk-html";
import { findDeskTicket } from "@/lib/desk";
import { DESK_TERMINAL_STATUSES } from "@/lib/desk-workflow";
import { notifyCustomerOfStaffComment, notifyStaffOfCustomerReply } from "@/lib/email-notifications";
import { afterResponse } from "@/lib/mailer";

export const DESK_COMMENT_MAX = 20_000;

export const DESK_COMMENT_VISIBILITIES = ["INTERNAL", "PUBLIC"] as const;
export type DeskCommentVisibility = (typeof DESK_COMMENT_VISIBILITIES)[number];

export function isDeskCommentVisibility(value: string): value is DeskCommentVisibility {
  return (DESK_COMMENT_VISIBILITIES as readonly string[]).includes(value);
}

/** Staff posts may omit visibility. Omitted stays PUBLIC so older clients keep customer-facing replies. */
export function parseStaffCommentVisibility(value: unknown):
  | { ok: true; visibility: DeskCommentVisibility }
  | { ok: false; error: string } {
  if (value == null || value === "") return { ok: true, visibility: "PUBLIC" };
  if (typeof value !== "string" || !isDeskCommentVisibility(value)) {
    return { ok: false, error: "Choose Internal Notes or Customer Comments." };
  }
  return { ok: true, visibility: value };
}

export function sanitizeDeskComment(body: unknown) {
  if (typeof body !== "string") return { ok: false as const, error: "Enter a comment." };
  const trimmed = body.trim();
  if (!trimmed) return { ok: false as const, error: "Enter a comment." };
  if (trimmed.length > DESK_COMMENT_MAX) return { ok: false as const, error: "Comment is too long." };
  const looksLikeHtml = /<\/?[a-z][\s\S]*>/i.test(trimmed);
  const sanitized = looksLikeHtml ? sanitizeDeskHtml(trimmed) : sanitizeDeskHtml(`<p>${escapePlain(trimmed)}</p>`);
  const text = deskHtmlToText(sanitized);
  if (!text) return { ok: false as const, error: "Enter a comment." };
  return { ok: true as const, body: sanitized };
}

function escapePlain(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function serializeDeskComment(comment: {
  id: string;
  authorType: "STAFF" | "CUSTOMER";
  visibility?: DeskCommentVisibility | null;
  body: string;
  createdAt: Date;
  staffUser: { id: string; name: string; email: string } | null;
  customer: { id: string; name: string; email: string } | null;
}) {
  const authorName =
    comment.authorType === "STAFF"
      ? (comment.staffUser?.name ?? "Staff")
      : (comment.customer?.name ?? "Customer");
  return {
    id: comment.id,
    authorType: comment.authorType,
    visibility: (comment.visibility === "INTERNAL" ? "INTERNAL" : "PUBLIC") as DeskCommentVisibility,
    authorName,
    body: sanitizeDeskHtml(comment.body),
    createdAt: comment.createdAt.toISOString(),
  };
}

const commentInclude = {
  staffUser: { select: { id: true, name: true, email: true } },
  customer: { select: { id: true, name: true, email: true } },
} as const;

export async function listDeskTicketComments(ticketId: string) {
  const comments = await prisma.deskTicketComment.findMany({
    where: { ticketId },
    orderBy: { createdAt: "asc" },
    include: commentInclude,
  });
  return comments.map(serializeDeskComment);
}

/** Portal reads only PUBLIC comments. INTERNAL notes never leave this query. */
export async function listPortalTicketComments(ticketId: string) {
  const comments = await prisma.deskTicketComment.findMany({
    where: { ticketId, visibility: "PUBLIC" },
    orderBy: { createdAt: "asc" },
    include: commentInclude,
  });
  return comments.map(serializeDeskComment);
}

export async function addStaffDeskComment(
  ticketIdOrKey: string,
  staffUserId: string,
  body: unknown,
  visibility?: unknown,
) {
  const ticket = await findDeskTicket(ticketIdOrKey);
  if (!ticket) return { ok: false as const, error: "Ticket not found.", status: 404 as const };
  const parsed = sanitizeDeskComment(body);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, status: 400 as const };
  const vis = parseStaffCommentVisibility(visibility);
  if (!vis.ok) return { ok: false as const, error: vis.error, status: 400 as const };
  const comment = await prisma.$transaction(async (tx) => {
    const created = await tx.deskTicketComment.create({
      data: {
        ticketId: ticket.id,
        authorType: "STAFF",
        staffUserId,
        body: parsed.body,
        visibility: vis.visibility,
      },
      include: commentInclude,
    });
    await tx.deskTicket.update({
      where: { id: ticket.id },
      data: { updatedAt: new Date() },
    });
    if (created.visibility === "PUBLIC") {
      // Filtered in the write, so two replies sent together keep the first one's time.
      await tx.deskTicket.updateMany({
        where: { id: ticket.id, firstRespondedAt: null },
        data: { firstRespondedAt: created.createdAt },
      });
    }
    return created;
  });
  if (comment.visibility === "PUBLIC") {
    await afterResponse(() => notifyCustomerOfStaffComment(comment.id));
  }
  return { ok: true as const, comment: serializeDeskComment(comment) };
}

export async function addCustomerDeskComment(
  ticketId: string,
  customerId: string,
  body: unknown,
  visibility?: unknown,
) {
  if (visibility === "INTERNAL") {
    return { ok: false as const, error: "Customer comments are always visible to the customer.", status: 400 as const };
  }
  const ticket = await prisma.deskTicket.findFirst({
    where: { id: ticketId, customerId },
  });
  if (!ticket) return { ok: false as const, error: "Ticket not found.", status: 404 as const };
  const parsed = sanitizeDeskComment(body);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, status: 400 as const };

  const comment = await prisma.$transaction(async (tx) => {
    const created = await tx.deskTicketComment.create({
      data: {
        ticketId: ticket.id,
        authorType: "CUSTOMER",
        customerId,
        body: parsed.body,
        visibility: "PUBLIC",
      },
      include: commentInclude,
    });
    await tx.deskTicket.update({
      where: { id: ticket.id },
      data: { updatedAt: new Date() },
    });
    // Filtered in the write itself, so a ticket closed a moment ago stays closed.
    await tx.deskTicket.updateMany({
      where: { id: ticket.id, status: { notIn: [...DESK_TERMINAL_STATUSES] } },
      data: { status: "CUSTOMER_RESPONDED" },
    });
    return created;
  });
  await afterResponse(() => notifyStaffOfCustomerReply(comment.id));

  return { ok: true as const, comment: serializeDeskComment(comment) };
}
