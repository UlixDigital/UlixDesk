/**
 * Who gets which email. Every function reads the rows it needs, checks the
 * Settings switch through sendFlowEmail, and never throws.
 *
 * Internal Notes are excluded in the database query itself, so a caller cannot
 * email one by mistake. Project task comments have no notification at all.
 */
import { getWorkspaceTimeZone } from "@/lib/bill-rates";
import { prisma } from "@/lib/db";
import { deskHtmlToText } from "@/lib/desk-html";
import { deskTicketKey, deskUrgencyMeta } from "@/lib/desk-workflow";
import {
  customerCommentEmail,
  portalInviteEmail,
  staffTicketEmail,
  teamLinkEmail,
} from "@/lib/email-templates";
import { sendFlowEmail, supportInboxAddress } from "@/lib/mailer";

/**
 * Links in mail a customer triggers come only from configuration. The request's
 * Host header is chosen by the sender, so it must not end up in a staff inbox.
 */
function configuredOrigin() {
  return (process.env.ULIXDESK_PUBLIC_ORIGIN ?? "").trim().replace(/\/$/, "") || null;
}

export async function sendPortalInviteEmail(input: {
  email: string;
  name: string;
  url: string;
  expiresAt: Date;
}) {
  return sendFlowEmail("portalInvites", async () => ({
    to: input.email,
    content: portalInviteEmail({ ...input, timeZone: await getWorkspaceTimeZone() }),
  }));
}

export async function sendTeamLinkEmail(input: {
  kind: "invite" | "reset";
  email: string;
  name: string;
  url: string;
  expiresAt: Date;
}) {
  return sendFlowEmail("teamInvites", async () => ({
    to: input.email,
    content: teamLinkEmail({ ...input, timeZone: await getWorkspaceTimeZone() }),
  }));
}

/** A staff Customer Comment, sent to the ticket's active portal customer. */
export async function notifyCustomerOfStaffComment(commentId: string) {
  return sendFlowEmail("ticketUpdates", async () => {
    const comment = await prisma.deskTicketComment.findFirst({
      where: { id: commentId, visibility: "PUBLIC", authorType: "STAFF" },
      include: {
        staffUser: { select: { name: true } },
        ticket: {
          select: {
            id: true,
            ticketNumber: true,
            summary: true,
            customer: { select: { email: true, name: true, active: true } },
          },
        },
      },
    });
    const customer = comment?.ticket.customer;
    if (!comment || !customer?.active) return null;
    const base = (process.env.PORTAL_PUBLIC_URL ?? "").trim().replace(/\/$/, "") || configuredOrigin();
    return {
      to: customer.email,
      content: customerCommentEmail({
        name: customer.name,
        ticketKey: deskTicketKey(comment.ticket.ticketNumber),
        summary: comment.ticket.summary,
        comment: deskHtmlToText(comment.body),
        author: comment.staffUser?.name ?? "The Ulix team",
        url: base ? `${base}/portal/tickets/${comment.ticket.id}` : null,
        at: comment.createdAt,
        timeZone: await getWorkspaceTimeZone(),
      }),
    };
  });
}

/** The assignee while their account is active, otherwise the support inbox. */
function staffRecipient(assignee: { email: string; deactivatedAt: Date | null } | null) {
  return assignee && !assignee.deactivatedAt ? assignee.email : supportInboxAddress();
}

const staffTicketSelect = {
  id: true,
  ticketNumber: true,
  summary: true,
  urgency: true,
  assignee: { select: { email: true, deactivatedAt: true } },
} as const;

function ticketUrl(ticketId: string) {
  const origin = configuredOrigin();
  return origin ? `${origin}/desk/${ticketId}` : null;
}

export async function notifyStaffOfPortalTicket(ticketId: string) {
  return sendFlowEmail("ticketUpdates", async () => {
    const ticket = await prisma.deskTicket.findFirst({
      where: { id: ticketId, source: "PORTAL" },
      select: {
        ...staffTicketSelect,
        detailsText: true,
        createdAt: true,
        customer: { select: { name: true } },
      },
    });
    const to = ticket ? staffRecipient(ticket.assignee) : null;
    if (!ticket || !to) return null;
    return {
      to,
      content: staffTicketEmail({
        kind: "new",
        ticketKey: deskTicketKey(ticket.ticketNumber),
        summary: ticket.summary,
        customer: ticket.customer?.name ?? "A customer",
        urgency: ticket.urgency ? deskUrgencyMeta[ticket.urgency].label : null,
        body: ticket.detailsText ?? "",
        url: ticketUrl(ticket.id),
        at: ticket.createdAt,
        timeZone: await getWorkspaceTimeZone(),
      }),
    };
  });
}

export async function notifyStaffOfCustomerReply(commentId: string) {
  return sendFlowEmail("ticketUpdates", async () => {
    const comment = await prisma.deskTicketComment.findFirst({
      where: { id: commentId, visibility: "PUBLIC", authorType: "CUSTOMER" },
      include: {
        customer: { select: { name: true } },
        ticket: { select: staffTicketSelect },
      },
    });
    const to = comment ? staffRecipient(comment.ticket.assignee) : null;
    if (!comment || !to) return null;
    return {
      to,
      content: staffTicketEmail({
        kind: "reply",
        ticketKey: deskTicketKey(comment.ticket.ticketNumber),
        summary: comment.ticket.summary,
        customer: comment.customer?.name ?? "A customer",
        urgency: null,
        body: deskHtmlToText(comment.body),
        url: ticketUrl(comment.ticket.id),
        at: comment.createdAt,
        timeZone: await getWorkspaceTimeZone(),
      }),
    };
  });
}
