import { prisma } from "@/lib/db";
import { deskHtmlToText, sanitizeDeskHtml } from "@/lib/desk-html";
import { deskTicketKey, parseDeskTicketKey } from "@/lib/desk-workflow";
import { validateDeskAttachment, type DeskAttachmentCheck } from "@/lib/desk-attachments";
import { validateDeskCreate, type DeskFieldInput } from "@/lib/desk-validation";
import { listPortalTicketComments } from "@/lib/desk-comments";
import type { PortalCustomer } from "@/lib/portal-session";
import { notifyStaffOfPortalTicket } from "@/lib/email-notifications";
import { afterResponse } from "@/lib/mailer";

export async function listPortalTickets(customerId: string) {
  const tickets = await prisma.deskTicket.findMany({
    where: { customerId },
    orderBy: [{ updatedAt: "desc" }, { ticketNumber: "desc" }],
    include: { _count: { select: { attachments: true } } },
  });
  return tickets.map((ticket) => ({
    id: ticket.id,
    key: deskTicketKey(ticket.ticketNumber),
    ticketNumber: ticket.ticketNumber,
    summary: ticket.summary,
    status: ticket.status,
    urgency: ticket.urgency,
    dueDate: ticket.dueDate?.toISOString() ?? null,
    updatedAt: ticket.updatedAt.toISOString(),
    attachmentCount: ticket._count.attachments,
  }));
}

export async function findPortalTicket(customerId: string, idOrKey: string) {
  const ticketNumber = parseDeskTicketKey(idOrKey);
  return prisma.deskTicket.findFirst({
    where: {
      customerId,
      ...(ticketNumber ? { ticketNumber } : { id: idOrKey }),
    },
    include: {
      attachments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
        },
      },
    },
  });
}

export async function serializePortalTicketDetail(
  ticket: NonNullable<Awaited<ReturnType<typeof findPortalTicket>>>,
) {
  return {
    id: ticket.id,
    key: deskTicketKey(ticket.ticketNumber),
    ticketNumber: ticket.ticketNumber,
    reporterEmail: ticket.reporterEmail,
    summary: ticket.summary,
    websiteUrl: ticket.websiteUrl,
    detailsHtml: ticket.detailsHtml ? sanitizeDeskHtml(ticket.detailsHtml) : null,
    dueDate: ticket.dueDate?.toISOString() ?? null,
    urgency: ticket.urgency,
    status: ticket.status,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    attachments: ticket.attachments.map((file) => ({
      id: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      createdAt: file.createdAt.toISOString(),
    })),
    comments: await listPortalTicketComments(ticket.id),
  };
}

export async function createPortalTicket(customer: PortalCustomer, input: DeskFieldInput) {
  const parsed = validateDeskCreate({
    ...input,
    reporterEmail:
      typeof input.reporterEmail === "string" && input.reporterEmail.trim()
        ? input.reporterEmail
        : customer.email,
    assigneeId: undefined,
  });
  if (!parsed.ok) return parsed;
  const detailsHtml = parsed.fields.detailsHtml ? sanitizeDeskHtml(parsed.fields.detailsHtml) : null;
  const detailsText = detailsHtml ? deskHtmlToText(detailsHtml) : null;
  const ticket = await prisma.deskTicket.create({
    data: {
      reporterEmail: parsed.fields.reporterEmail,
      summary: parsed.fields.summary,
      websiteUrl: parsed.fields.websiteUrl,
      detailsHtml,
      detailsText,
      dueDate: parsed.fields.dueDate,
      urgency: parsed.fields.urgency,
      source: "PORTAL",
      customerId: customer.id,
      status: "OPEN",
    },
  });
  await afterResponse(() => notifyStaffOfPortalTicket(ticket.id));
  return { ok: true as const, ticket };
}

export async function addPortalAttachments(
  customerId: string,
  idOrKey: string,
  files: Array<{ fileName: string; mimeType: string; sizeBytes: number; content: Buffer }>,
) {
  const ticket = await findPortalTicket(customerId, idOrKey);
  if (!ticket) return { ok: false as const, error: "Ticket not found.", status: 404 as const };
  if (!files.length) return { ok: false as const, error: "Choose a file to upload.", status: 400 as const };

  const existingCount = ticket.attachments.length;
  const created = [];
  for (const file of files) {
    const checked: DeskAttachmentCheck = validateDeskAttachment({
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      existingCount,
      incomingCount: files.length,
    });
    if (!checked.ok) return { ok: false as const, error: checked.error, status: 400 as const };
    const row = await prisma.deskTicketAttachment.create({
      data: {
        ticketId: ticket.id,
        uploadedById: null,
        fileName: checked.fileName,
        mimeType: checked.mimeType,
        sizeBytes: checked.sizeBytes,
        content: Uint8Array.from(file.content),
      },
      select: {
        id: true,
        fileName: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
    });
    created.push(row);
  }
  return { ok: true as const, attachments: created };
}

export async function getPortalAttachment(customerId: string, idOrKey: string, attachmentId: string) {
  const ticket = await findPortalTicket(customerId, idOrKey);
  if (!ticket) return null;
  return prisma.deskTicketAttachment.findFirst({
    where: { id: attachmentId, ticketId: ticket.id },
  });
}
