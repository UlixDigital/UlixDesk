import { NextResponse } from "next/server";
import { publicOrigin } from "@/lib/auth";
import { gmailMockEnabled, gmailSignInConfigured } from "@/lib/planner-gmail-config";
import { verifyGmailOAuthState } from "@/lib/planner-gmail-oauth";
import { plannerGmailSessionActor } from "@/lib/planner-gmail-session";

export const dynamic = "force-dynamic";

const MOCK_ACCOUNTS = [
  "anupa@ulixdigital.com",
  "anupa@wsiwebenhancers.com",
  "expire@ulix.test",
  "revoked@ulix.test",
];

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function GET(request: Request) {
  const origin = await publicOrigin();
  if (!gmailMockEnabled() || !gmailSignInConfigured()) {
    return NextResponse.redirect(new URL("/planner?gmail=unconfigured", origin));
  }
  const actor = await plannerGmailSessionActor();
  if (!actor) {
    return NextResponse.redirect(new URL("/login?next=/planner", origin));
  }
  const url = new URL(request.url);
  const state = url.searchParams.get("state") ?? "";
  const parsed = verifyGmailOAuthState(state);
  if (!parsed || parsed.userId !== actor.id) {
    return NextResponse.redirect(new URL("/planner?gmail=error", origin));
  }
  const chosen = (url.searchParams.get("email") ?? "").trim().toLowerCase();
  if (chosen) {
    const callback = new URL("/api/planner/gmail/callback", origin);
    callback.searchParams.set("code", `mock:${chosen}`);
    callback.searchParams.set("state", state);
    return NextResponse.redirect(callback);
  }
  const buttons = MOCK_ACCOUNTS.map(
    (email) =>
      `<p><a href="/api/planner/gmail/mock?state=${encodeURIComponent(state)}&email=${encodeURIComponent(email)}">${escapeHtml(email)}</a></p>`,
  ).join("");
  const html = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><title>Mock Gmail sign-in</title></head>
  <body>
    <h1>Mock Gmail sign-in</h1>
    <p>Choose a test account. This page is only available when Gmail mock mode is on.</p>
    ${buttons}
    <form method="get" action="/api/planner/gmail/mock">
      <input type="hidden" name="state" value="${escapeHtml(state)}">
      <label>Other email <input name="email" type="email" required></label>
      <button type="submit">Connect</button>
    </form>
  </body>
</html>`;
  return new NextResponse(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}
