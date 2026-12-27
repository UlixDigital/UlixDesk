import { NextResponse } from "next/server";
import { publicOrigin } from "@/lib/auth";
import {
  GMAIL_CSRF_COOKIE,
  GMAIL_CSRF_MAX_AGE,
  gmailSignInConfigured,
} from "@/lib/planner-gmail-config";
import { createGmailOAuthNonce, signGmailOAuthState } from "@/lib/planner-gmail-oauth";
import { getGmailProvider } from "@/lib/planner-gmail-provider";
import { plannerGmailSessionActor } from "@/lib/planner-gmail-session";

export const dynamic = "force-dynamic";

function plannerRedirect(origin: string, status: string) {
  return NextResponse.redirect(new URL(`/planner?gmail=${encodeURIComponent(status)}`, origin));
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
  const nonce = createGmailOAuthNonce();
  const state = signGmailOAuthState({ userId: actor.id, nonce });
  const redirectUri = `${origin}/api/planner/gmail/callback`;
  const location = getGmailProvider().authorizationUrl({ state, redirectUri });
  const response = NextResponse.redirect(location);
  response.cookies.set(GMAIL_CSRF_COOKIE, nonce, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: GMAIL_CSRF_MAX_AGE,
    secure: process.env.NODE_ENV === "production",
  });
  void request;
  return response;
}
