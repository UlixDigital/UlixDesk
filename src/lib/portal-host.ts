import { hostnameFromHost } from "@/lib/timer-api-guard";
import { isStaticBypass } from "@/lib/static-bypass";

/**
 * Support portal hostnames. Port is ignored.
 * `staging.support.` is checked first so it is not treated as a staff host.
 */
export function isSupportHost(host: string | null | undefined) {
  if (!host) return false;
  const hostname = hostnameFromHost(host);
  if (!hostname) return false;
  return hostname.startsWith("staging.support.") || hostname.startsWith("support.");
}

export function isPortalPath(pathname: string) {
  return pathname === "/portal" || pathname.startsWith("/portal/");
}

export function isPortalApiPath(pathname: string) {
  return pathname === "/api/portal" || pathname.startsWith("/api/portal/");
}

/** Clean paths rewritten onto `/portal/*` when the request arrives on a support host. */
export function rewriteSupportPath(pathname: string): string | null {
  if (pathname === "/") return "/portal";
  if (pathname === "/login") return "/portal/login";
  if (pathname === "/new") return "/portal/new";
  if (pathname === "/invite" || pathname.startsWith("/invite/")) return `/portal${pathname}`;
  // There is no `/portal/tickets` page: the ticket list is the portal home.
  if (pathname === "/tickets" || pathname === "/tickets/") return "/portal";
  if (pathname.startsWith("/tickets/")) return `/portal${pathname}`;
  return null;
}

export function isSupportAllowedPath(pathname: string) {
  if (pathname.startsWith("/_next/")) return true;
  if (isStaticBypass(pathname)) return true;
  if (isPortalApiPath(pathname) || isPortalPath(pathname)) return true;
  return rewriteSupportPath(pathname) !== null;
}

export type SupportHostDecision =
  | { type: "allow" }
  | { type: "rewrite"; pathname: string }
  | { type: "not-found"; api: boolean };

export function supportHostDecision(pathname: string): SupportHostDecision {
  const rewritten = rewriteSupportPath(pathname);
  if (rewritten) return { type: "rewrite", pathname: rewritten };
  if (isSupportAllowedPath(pathname)) return { type: "allow" };
  return { type: "not-found", api: pathname.startsWith("/api/") };
}
