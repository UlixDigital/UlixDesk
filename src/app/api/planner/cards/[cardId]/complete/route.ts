import { authorizeApiRequest, jsonApi, optionsResponse } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { authCopy } from "@/lib/auth-copy";
import { prisma } from "@/lib/db";
import { can } from "@/lib/permissions";
import { setPlannerCardCompleted } from "@/lib/planner";
import { plannerCopy } from "@/lib/planner-copy";
import { timeCopy } from "@/lib/time-copy";

export const dynamic = "force-dynamic";

export function OPTIONS(request: Request) {
  return optionsResponse(request);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ cardId: string }> },
) {
  const actor = await authorizeApiRequest(request, { requireJson: true });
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonApi(request, apiError(timeCopy.invalidJsonBody, apiCodes.INVALID_JSON), 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return jsonApi(request, apiError(timeCopy.invalidJson, apiCodes.INVALID_JSON), 400);
  }
  const completed = (body as Record<string, unknown>).completed;
  if (typeof completed !== "boolean") {
    return jsonApi(request, apiError(timeCopy.invalidJson, apiCodes.INVALID_JSON), 400);
  }

  const { cardId } = await context.params;
  const card = await prisma.plannerCard.findUnique({
    where: { id: cardId },
    include: { list: { include: { board: true } } },
  });
  if (!card || card.archivedAt || card.list.archivedAt || card.list.board.archivedAt) {
    return jsonApi(request, apiError(plannerCopy.notFound, apiCodes.PLANNER_NOT_FOUND), 404);
  }

  const updated = await setPlannerCardCompleted({
    actor: { id: user.id, role: user.role },
    cardId,
    completed,
  });
  if (!updated.ok) {
    const missing = updated.error === plannerCopy.notFound;
    return jsonApi(
      request,
      apiError(updated.error, missing ? apiCodes.PLANNER_NOT_FOUND : apiCodes.FORBIDDEN),
      missing ? 404 : 403,
    );
  }
  return jsonApi(request, {
    card: {
      id: updated.card.id,
      completed: updated.card.completed,
    },
  });
}
