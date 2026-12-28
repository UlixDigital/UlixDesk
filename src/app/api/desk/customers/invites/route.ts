import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { readDeskJson, requireDeskApiUser } from "@/lib/desk-api";
import { createDeskCustomerInvite, listPendingDeskInvites, requestOrigin } from "@/lib/portal-customers";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await requireDeskApiUser(request, { requireJson: false });
  if (user instanceof Response) return user;
  return jsonApi(request, { invites: await listPendingDeskInvites() });
}

export async function POST(request: Request) {
  const user = await requireDeskApiUser(request, { requireJson: true });
  if (user instanceof Response) return user;
  const parsed = await readDeskJson(request);
  if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
  const created = await createDeskCustomerInvite(user.id, parsed.body, requestOrigin(request));
  if (!created.ok) return jsonApi(request, apiError(created.error, apiCodes.DESK_INVALID), 400);
  return jsonApi(request, { invite: created.invite, inviteUrl: created.inviteUrl }, 201);
}
