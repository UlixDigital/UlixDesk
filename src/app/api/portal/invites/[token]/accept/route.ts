import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { acceptDeskCustomerInvite } from "@/lib/portal-customers";
import { readPortalJson } from "@/lib/portal-api";
import { PORTAL_SESSION_COOKIE, portalSessionCookieOptions } from "@/lib/portal-session";
import { jsonContentTypeRefusal, unauthenticatedApiRefusal } from "@/lib/timer-api-guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request, context: { params: Promise<{ token: string }> }) {
  const typeRefusal = jsonContentTypeRefusal(request);
  if (typeRefusal) return typeRefusal;
  const refused = unauthenticatedApiRefusal(request);
  if (refused) return refused;
  const parsed = await readPortalJson(request);
  if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
  const { token } = await context.params;
  const password = typeof parsed.body.password === "string" ? parsed.body.password : "";
  const confirm = typeof parsed.body.confirmPassword === "string" ? parsed.body.confirmPassword : "";
  const accepted = await acceptDeskCustomerInvite(token, password, confirm);
  if (!accepted.ok) {
    return jsonApi(request, apiError(accepted.error, apiCodes.DESK_INVALID), accepted.status);
  }
  const response = jsonApi(request, { customer: accepted.customer }, 201);
  response.headers.append(
    "set-cookie",
    serializePortalCookie(accepted.session.token, accepted.session.expiresAt),
  );
  return response;
}

function serializePortalCookie(token: string, expiresAt: Date) {
  const options = portalSessionCookieOptions(expiresAt);
  const parts = [
    `${PORTAL_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Expires=${expiresAt.toUTCString()}`,
  ];
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}
