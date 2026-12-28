import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { requirePortalApiCustomer } from "@/lib/portal-api";
import { findPortalTicket, serializePortalTicketDetail } from "@/lib/portal-tickets";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const customer = await requirePortalApiCustomer(request, { requireJson: false });
  if (customer instanceof Response) return customer;
  const { id } = await context.params;
  const ticket = await findPortalTicket(customer.id, id);
  if (!ticket) return jsonApi(request, apiError("Ticket not found.", apiCodes.DESK_NOT_FOUND), 404);
  return jsonApi(request, { ticket: await serializePortalTicketDetail(ticket) });
}
