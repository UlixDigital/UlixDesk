import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { authCopy } from "@/lib/auth-copy";
import { customerFromCookieHeader, type PortalCustomer } from "@/lib/portal-session";
import { jsonContentTypeRefusal, unauthenticatedApiRefusal } from "@/lib/timer-api-guard";

export async function requirePortalApiCustomer(
  request: Request,
  options: { requireJson: boolean },
): Promise<PortalCustomer | Response> {
  if (options.requireJson) {
    const typeRefusal = jsonContentTypeRefusal(request);
    if (typeRefusal) return typeRefusal;
  }
  const refused = unauthenticatedApiRefusal(request);
  if (refused) return refused;
  const customer = await customerFromCookieHeader(request.headers.get("cookie"));
  if (!customer) {
    return jsonApi(request, apiError(authCopy.apiAuthRequired, apiCodes.AUTH_REQUIRED), 401);
  }
  return customer;
}

export async function readPortalJson(request: Request) {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return { ok: false as const, error: "Send a JSON object." };
    }
    return { ok: true as const, body: body as Record<string, unknown> };
  } catch {
    return { ok: false as const, error: "Send a JSON object." };
  }
}
