import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { readDeskJson, requireDeskApiUser } from "@/lib/desk-api";
import { addStaffDeskComment, listDeskTicketComments } from "@/lib/desk-comments";
import { findDeskTicket } from "@/lib/desk";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireDeskApiUser(request, { requireJson: false });
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const ticket = await findDeskTicket(id);
  if (!ticket) return jsonApi(request, apiError("Ticket not found.", apiCodes.DESK_NOT_FOUND), 404);
  return jsonApi(request, { comments: await listDeskTicketComments(ticket.id) });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireDeskApiUser(request, { requireJson: true });
  if (user instanceof Response) return user;
  const parsed = await readDeskJson(request);
  if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
  const { id } = await context.params;
  const created = await addStaffDeskComment(id, user.id, parsed.body.body, parsed.body.visibility);
  if (!created.ok) {
    const code = created.status === 404 ? apiCodes.DESK_NOT_FOUND : apiCodes.DESK_INVALID;
    return jsonApi(request, apiError(created.error, code), created.status);
  }
  return jsonApi(request, { comment: created.comment }, 201);
}
