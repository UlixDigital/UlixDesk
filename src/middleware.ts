import { NextResponse, type NextRequest } from "next/server";
import { isTokenApiPath, sessionGate } from "@/lib/access-decision";
import { bearerSkipsHostCheck, hostGuardRefusal } from "@/lib/host-guard";
import { isSupportHost, supportHostDecision } from "@/lib/portal-host";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { clearedSessionCookie, SESSION_COOKIE, verifySessionCookie } from "@/lib/session-cookie";

export async function middleware(request: NextRequest) {
  const refused = hostGuardRefusal({
    pathname: request.nextUrl.pathname,
    host: request.headers.get("host"),
    authorization: request.headers.get("authorization"),
  });
  if (refused) return refused;

  const host = request.headers.get("host");
  if (isSupportHost(host)) {
    return supportHostResponse(request);
  }

  const tokenApi = bearerSkipsHostCheck(
    request.nextUrl.pathname,
    request.headers.get("authorization"),
  );
  // A bearer call is authenticated by the route. Pages need a signed session cookie.
  const cookie = request.cookies.get(SESSION_COOKIE)?.value ?? "";
  const secret = process.env.ULIXDESK_SESSION_SECRET ?? "";
  const signatureOk = cookie ? Boolean(await verifySessionCookie(cookie, secret)) : false;
  const gate = sessionGate({
    pathname: request.nextUrl.pathname,
    hasValidSession: signatureOk,
    isTokenApi: tokenApi || isTokenApiPath(request.nextUrl.pathname),
  });

  if (gate.type === "redirect") {
    const url = request.nextUrl.clone();
    const target = new URL(gate.to, request.url);
    url.pathname = target.pathname;
    url.search = target.search;
    const response = NextResponse.redirect(url);
    if (cookie && !signatureOk) clearCookie(response);
    return response;
  }

  const headers = new Headers(request.headers);
  headers.set(REQUEST_PATH_HEADER, request.nextUrl.pathname);
  const response = NextResponse.next({ request: { headers } });
  if (cookie && !signatureOk) clearCookie(response);
  return response;
}

function supportHostResponse(request: NextRequest) {
  const decision = supportHostDecision(request.nextUrl.pathname);
  if (decision.type === "not-found") {
    if (decision.api) {
      return NextResponse.json({ error: "Not found." }, { status: 404, headers: { "cache-control": "no-store" } });
    }
    return new NextResponse("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  }

  const headers = new Headers(request.headers);
  if (decision.type === "rewrite") {
    const url = request.nextUrl.clone();
    url.pathname = decision.pathname;
    headers.set(REQUEST_PATH_HEADER, decision.pathname);
    return NextResponse.rewrite(url, { request: { headers } });
  }

  headers.set(REQUEST_PATH_HEADER, request.nextUrl.pathname);
  return NextResponse.next({ request: { headers } });
}

function clearCookie(response: NextResponse) {
  response.cookies.set(SESSION_COOKIE, "", clearedSessionCookie());
}

export const config = {
  // Known Next static files and the current public files only. Do not skip
  // `/_next/image` or every image extension: the optimizer and a later route
  // with that extension must stay behind login.
  matcher: ["/((?!_next/static|favicon\\.ico|icon\\.svg|ulix-logo\\.svg|ulix-logo-on-dark\\.svg).*)"],
};
