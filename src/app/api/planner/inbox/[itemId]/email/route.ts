import { authorizeApiRequest, jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { authCopy } from "@/lib/auth-copy";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { plannerCopy } from "@/lib/planner-copy";
import { readPlannerGmailEmail } from "@/lib/planner-gmail";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function GET(request: Request, context: { params: Promise<{ itemId: string }> }) {
  const actor = await authorizeApiRequest(request, { requireJson: false });
  if (actor instanceof Response) return actor;
  const user = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { id: true, role: true, deactivatedAt: true },
  });
  if (!user || user.deactivatedAt) {
    return jsonApi(request, apiError(authCopy.apiAuthRequired, apiCodes.AUTH_REQUIRED), 401);
  }
  if (!can(user, "usePlanner")) {
    return jsonApi(request, apiError(plannerCopy.denied, apiCodes.FORBIDDEN), 403);
  }

  const { itemId } = await context.params;
  const read = await readPlannerGmailEmail({ actor: { id: user.id, role: user.role }, itemId });
  if (!read.ok) {
    const code = read.status === 403 ? apiCodes.FORBIDDEN : apiCodes.PLANNER_NOT_FOUND;
    const status = read.status === 400 ? 400 : read.status;
    return jsonApi(request, apiError(read.error, read.status === 400 ? apiCodes.PLANNER_NOT_FOUND : code), status);
  }
  return jsonApi(request, {
    email: {
      ...read.email,
      receivedAt: read.email.receivedAt?.toISOString() ?? null,
    },
  });
}
