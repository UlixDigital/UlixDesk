import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { filesFromFormData, readDeskJson, requireDeskApiUser } from "@/lib/desk-api";
import { addDeskAttachments, createDeskTicket, listDeskTickets, serializeDeskTicketListItem } from "@/lib/desk";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireDeskApiUser(request, { requireJson: false });
  if (user instanceof Response) return user;
  const url = new URL(request.url);
  const tickets = await listDeskTickets({
    status: url.searchParams.get("status"),
    urgency: url.searchParams.get("urgency"),
    assigneeId: url.searchParams.get("assigneeId"),
    search: url.searchParams.get("search"),
  });
  return jsonApi(request, { tickets });
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  const multipart = contentType.toLowerCase().includes("multipart/form-data");
  const user = await requireDeskApiUser(request, { requireJson: !multipart });
  if (user instanceof Response) return user;

  let input: Record<string, unknown> = {};
  let files: Array<{ fileName: string; mimeType: string; sizeBytes: number; content: Buffer }> = [];

  if (multipart) {
    const form = await request.formData();
    input = {
      reporterEmail: form.get("reporterEmail"),
      summary: form.get("summary"),
      websiteUrl: form.get("websiteUrl"),
      detailsHtml: form.get("detailsHtml"),
      dueDate: form.get("dueDate"),
      urgency: form.get("urgency"),
      assigneeId: form.get("assigneeId"),
      customerId: form.get("customerId"),
    };
    files = await filesFromFormData(form);
  } else {
    const parsed = await readDeskJson(request);
    if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
    input = parsed.body;
  }

  const created = await createDeskTicket(user, input);
  if (!created.ok) return jsonApi(request, apiError(created.error, apiCodes.DESK_INVALID), 400);

  if (files.length) {
    const uploaded = await addDeskAttachments(user, created.ticket.id, files);
    if (!uploaded.ok) {
      return jsonApi(request, apiError(uploaded.error, apiCodes.DESK_INVALID), uploaded.status);
    }
  }

  const ticket = await prisma.deskTicket.findUniqueOrThrow({
    where: { id: created.ticket.id },
    include: {
      assignee: { select: { id: true, name: true, email: true, role: true } },
      createdBy: { select: { id: true, name: true, email: true, role: true } },
      customer: { select: { id: true, name: true, email: true, company: true } },
      _count: { select: { attachments: true } },
    },
  });
  return jsonApi(request, { ticket: serializeDeskTicketListItem(ticket) }, 201);
}
