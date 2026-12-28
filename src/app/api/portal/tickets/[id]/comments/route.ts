import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { addCustomerDeskComment } from "@/lib/desk-comments";
import { readPortalJson, requirePortalApiCustomer } from "@/lib/portal-api";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const customer = await requirePortalApiCustomer(request, { requireJson: true });
  if (customer instanceof Response) return customer;
  const parsed = await readPortalJson(request);
  if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
  const { id } = await context.params;
  const created = await addCustomerDeskComment(id, customer.id, parsed.body.body, parsed.body.visibility);
  if (!created.ok) {
    const code = created.status === 404 ? apiCodes.DESK_NOT_FOUND : apiCodes.DESK_INVALID;
    return jsonApi(request, apiError(created.error, code), created.status);
  }
  return jsonApi(request, { comment: created.comment }, 201);
}
