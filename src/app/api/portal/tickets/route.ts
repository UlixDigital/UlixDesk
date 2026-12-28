import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { filesFromFormData } from "@/lib/desk-api";
import { readPortalJson, requirePortalApiCustomer } from "@/lib/portal-api";
import { addPortalAttachments, createPortalTicket, listPortalTickets } from "@/lib/portal-tickets";
import { deskTicketKey } from "@/lib/desk-workflow";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const customer = await requirePortalApiCustomer(request, { requireJson: false });
  if (customer instanceof Response) return customer;
  return jsonApi(request, { tickets: await listPortalTickets(customer.id) });
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  const multipart = contentType.toLowerCase().includes("multipart/form-data");
  const customer = await requirePortalApiCustomer(request, { requireJson: !multipart });
  if (customer instanceof Response) return customer;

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
    };
    files = await filesFromFormData(form);
  } else {
    const parsed = await readPortalJson(request);
    if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
    input = parsed.body;
  }

  const created = await createPortalTicket(customer, input);
  if (!created.ok) return jsonApi(request, apiError(created.error, apiCodes.DESK_INVALID), 400);

  if (files.length) {
    const uploaded = await addPortalAttachments(customer.id, created.ticket.id, files);
    if (!uploaded.ok) {
      return jsonApi(request, apiError(uploaded.error, apiCodes.DESK_INVALID), uploaded.status);
    }
  }

  return jsonApi(
    request,
    {
      ticket: {
        id: created.ticket.id,
        key: deskTicketKey(created.ticket.ticketNumber),
        summary: created.ticket.summary,
        status: created.ticket.status,
      },
    },
    201,
  );
}
