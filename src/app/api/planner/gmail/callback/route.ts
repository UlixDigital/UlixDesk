import { NextResponse } from "next/server";
import { publicOrigin } from "@/lib/auth";
import { GMAIL_CSRF_COOKIE, gmailSignInConfigured } from "@/lib/planner-gmail-config";
import { completePlannerGmailOAuth } from "@/lib/planner-gmail";
import { gmailOAuthNoncesMatch, verifyGmailOAuthState } from "@/lib/planner-gmail-oauth";
import { plannerGmailSessionActor } from "@/lib/planner-gmail-session";
import { readCookieHeader } from "@/lib/session-cookie";

export const dynamic = "force-dynamic";

function plannerRedirect(origin: string, status: string) {
  const response = NextResponse.redirect(new URL(`/planner?gmail=${encodeURIComponent(status)}`, origin));
  response.cookies.set(GMAIL_CSRF_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.NODE_ENV === "production",
  });
  return response;
}

export async function GET(request: Request) {
  const origin = await publicOrigin();
  const actor = await plannerGmailSessionActor();
  if (!actor) {
    return NextResponse.redirect(new URL("/login?next=/planner", origin));
  }
  if (!gmailSignInConfigured()) {
    return plannerRedirect(origin, "unconfigured");
  }
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  const parsed = verifyGmailOAuthState(state);
  const cookieNonce = readCookieHeader(request.headers.get("cookie"), GMAIL_CSRF_COOKIE) ?? "";
  if (!parsed || !code || !cookieNonce || !gmailOAuthNoncesMatch(parsed.nonce, cookieNonce)) {
    return plannerRedirect(origin, "error");
  }
  if (parsed.userId !== actor.id) {
    return plannerRedirect(origin, "error");
  }
  const completed = await completePlannerGmailOAuth({
    actor,
    code,
    redirectUri: `${origin}/api/planner/gmail/callback`,
  });
  return plannerRedirect(origin, completed.ok ? "connected" : "error");
}
