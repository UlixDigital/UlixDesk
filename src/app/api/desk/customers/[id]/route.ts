import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { readDeskJson, requireDeskApiUser } from "@/lib/desk-api";
import { setDeskCustomerActive } from "@/lib/portal-customers";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireDeskApiUser(request, { requireJson: true });
  if (user instanceof Response) return user;
  const parsed = await readDeskJson(request);
  if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
  if (typeof parsed.body.active !== "boolean") {
    return jsonApi(request, apiError("Set active to true or false.", apiCodes.DESK_INVALID), 400);
  }
  const { id } = await context.params;
  const updated = await setDeskCustomerActive(id, parsed.body.active);
  if (!updated.ok) {
    return jsonApi(request, apiError(updated.error, apiCodes.DESK_NOT_FOUND), updated.status);
  }
  return jsonApi(request, { customer: updated.customer });
}
