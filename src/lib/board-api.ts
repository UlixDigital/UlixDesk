import { authorizeApiRequest, jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { authCopy } from "@/lib/auth-copy";
import { canUseBoards } from "@/lib/boards";
import { prisma } from "@/lib/db";

export async function requireBoardApiActor(request: Request, requireJson: boolean) {
  const actor = await authorizeApiRequest(request, { requireJson });
  if (actor instanceof Response) return actor;
  const user = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { id: true, role: true, deactivatedAt: true },
  });
  if (!user || user.deactivatedAt) {
    return jsonApi(request, apiError(authCopy.apiAuthRequired, apiCodes.AUTH_REQUIRED), 401);
  }
  if (!canUseBoards(user)) {
    return jsonApi(request, apiError(authCopy.manageDenied, apiCodes.FORBIDDEN), 403);
  }
  return user;
}

export async function readJsonObject(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return { ok: false as const, response: jsonApi(request, apiError("Send a JSON body.", apiCodes.INVALID_JSON), 400) };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false as const, response: jsonApi(request, apiError("Send a JSON object.", apiCodes.INVALID_JSON), 400) };
  }
  return { ok: true as const, body: body as Record<string, unknown> };
}

export function stringIds(value: unknown) {
  if (value == null) return null;
  if (!Array.isArray(value)) return null;
  return value.filter((item): item is string => typeof item === "string");
}
