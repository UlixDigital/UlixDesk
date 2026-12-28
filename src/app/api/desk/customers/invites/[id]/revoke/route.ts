import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { requireDeskApiUser } from "@/lib/desk-api";
import { revokeDeskCustomerInvite } from "@/lib/portal-customers";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await requireDeskApiUser(request, { requireJson: false });
  if (user instanceof Response) return user;
  const { id } = await context.params;
  const revoked = await revokeDeskCustomerInvite(id);
  if (!revoked.ok) {
    const code = revoked.status === 404 ? apiCodes.DESK_NOT_FOUND : apiCodes.DESK_INVALID;
    return jsonApi(request, apiError(revoked.error, code), revoked.status);
  }
  return jsonApi(request, { invite: revoked.invite });
}
