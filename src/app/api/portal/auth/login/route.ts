import { jsonApi } from "@/lib/api-auth";
import { apiCodes, apiError } from "@/lib/api-errors";
import { authenticatePortalLogin } from "@/lib/portal-customers";
import { readPortalJson } from "@/lib/portal-api";
import { portalCopy } from "@/lib/portal-copy";
import { PORTAL_SESSION_COOKIE, portalSessionCookieOptions } from "@/lib/portal-session";
import { jsonContentTypeRefusal, unauthenticatedApiRefusal } from "@/lib/timer-api-guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const typeRefusal = jsonContentTypeRefusal(request);
  if (typeRefusal) return typeRefusal;
  const refused = unauthenticatedApiRefusal(request);
  if (refused) return refused;
  const parsed = await readPortalJson(request);
  if (!parsed.ok) return jsonApi(request, apiError(parsed.error, apiCodes.INVALID_JSON), 400);
  const email = typeof parsed.body.email === "string" ? parsed.body.email : "";
  const password = typeof parsed.body.password === "string" ? parsed.body.password : "";
  const result = await authenticatePortalLogin(email, password);
  if (!result.ok) {
    return jsonApi(request, apiError(portalCopy.invalidLogin, apiCodes.INVALID_LOGIN), 401);
  }
  const response = jsonApi(request, { customer: result.customer });
  const options = portalSessionCookieOptions(result.session.expiresAt);
  const parts = [
    `${PORTAL_SESSION_COOKIE}=${encodeURIComponent(result.session.token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Expires=${result.session.expiresAt.toUTCString()}`,
  ];
  if (options.secure) parts.push("Secure");
  response.headers.append("set-cookie", parts.join("; "));
  return response;
}
