import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { findUsableInvite } from "@/lib/portal-customers";
import { portalCopy } from "@/lib/portal-copy";
import { unauthenticatedApiRefusal } from "@/lib/timer-api-guard";

export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const refused = unauthenticatedApiRefusal(request);
  if (refused) return refused;
  const { token } = await context.params;
  const invite = await findUsableInvite(token);
  if (!invite) {
    return jsonApi(request, apiError(portalCopy.inviteInvalid, apiCodes.DESK_NOT_FOUND), 404);
  }
  return jsonApi(request, {
    invite: { name: invite.name, email: invite.email, company: invite.company },
  });
}
