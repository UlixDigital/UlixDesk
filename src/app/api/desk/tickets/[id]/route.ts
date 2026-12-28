import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { readDeskJson, requireDeskApiUser } from "@/lib/desk-api";
import { findDeskTicket, updateDeskTicket } from "@/lib/desk";
import { serializeDeskComment } from "@/lib/desk-comments";
import { sanitizeDeskHtml } from "@/lib/desk-html";
import { allowedDeskTransitions, deskTicketKey } from "@/lib/desk-workflow";

export const dynamic = "force-dynamic";

function serializeDetail(ticket: NonNullable<Awaited<ReturnType<typeof findDeskTicket>>>) {
  return {
    id: ticket.id,
    key: deskTicketKey(ticket.ticketNumber),
    ticketNumber: ticket.ticketNumber,
    reporterEmail: ticket.reporterEmail,
    summary: ticket.summary,
    websiteUrl: ticket.websiteUrl,
    detailsHtml: ticket.detailsHtml ? sanitizeDeskHtml(ticket.detailsHtml) : null,
    detailsText: ticket.detailsText,
    dueDate: ticket.dueDate?.toISOString() ?? null,
    urgency: ticket.urgency,
    status: ticket.status,
    source: ticket.source,
    customer: ticket.customer,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    assignee: ticket.assignee,
    createdBy: ticket.createdBy,
    comments: ticket.comments.map(serializeDeskComment),
    attachments: ticket.attachments.map((file) => ({
      id: file.id,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      createdAt: file.createdAt.toISOString(),
      uploadedBy: file.uploadedBy,
    })),
    transitions: allowedDeskTransitions(ticket.status),
  };
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireDeskApiUser(request, { requireJson: false });
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const ticket = await findDeskTicket(id);
  if (!ticket) return jsonApi(request, apiError("Ticket not found.", apiCodes.DESK_NOT_FOUND), 404);
  return jsonApi(request, { ticket: serializeDetail(ticket) });
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireDeskApiUser(request, { requireJson: true });
  if (user instanceof Response) return user;
  const parsed = await readDeskJson(request);
  if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
  const { id } = await context.params;
  const updated = await updateDeskTicket(id, parsed.body);
  if (!updated.ok) {
    const code = updated.status === 404 ? apiCodes.DESK_NOT_FOUND : apiCodes.DESK_INVALID;
    return jsonApi(request, apiError(updated.error, code), updated.status);
  }
  const ticket = await findDeskTicket(updated.ticket.id);
  if (!ticket) return jsonApi(request, apiError("Ticket not found.", apiCodes.DESK_NOT_FOUND), 404);
  return jsonApi(request, { ticket: serializeDetail(ticket) });
}
