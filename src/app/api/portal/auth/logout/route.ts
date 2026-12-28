import { jsonApi } from "@/lib/api-auth";
import {
  PORTAL_SESSION_COOKIE,
  clearedPortalSessionCookie,
  destroyPortalSessionToken,
} from "@/lib/portal-session";
import { readCookieHeader } from "@/lib/session-cookie";
import { unauthenticatedApiRefusal } from "@/lib/timer-api-guard";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const refused = unauthenticatedApiRefusal(request);
  if (refused) return refused;
  const token = readCookieHeader(request.headers.get("cookie"), PORTAL_SESSION_COOKIE);
  await destroyPortalSessionToken(token);
  const response = jsonApi(request, { ok: true });
  const cleared = clearedPortalSessionCookie();
  const parts = [`${PORTAL_SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (cleared.secure) parts.push("Secure");
  response.headers.append("set-cookie", parts.join("; "));
  return response;
}
