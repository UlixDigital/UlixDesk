/** Paths that do not need a session cookie. The set-password token is the credential. */
export function isPublicPath(pathname: string) {
  return (
    pathname === "/login" ||
    pathname.startsWith("/login/") ||
    pathname === "/set-password" ||
    pathname.startsWith("/set-password/") ||
    pathname === "/api/health" ||
    pathname.startsWith("/api/health/") ||
    isExtensionHelpPath(pathname) ||
    isExtensionVersionPath(pathname) ||
    isClientInvoicePath(pathname) ||
    isClientQuotationPath(pathname) ||
    isStripeWebhookPath(pathname) ||
    isPortalPublicPath(pathname)
  );
}

/** Customer portal pages and APIs use a separate cookie, not the staff session. */
export function isPortalPublicPath(pathname: string) {
  return (
    pathname === "/portal" ||
    pathname.startsWith("/portal/") ||
    pathname === "/api/portal" ||
    pathname.startsWith("/api/portal/")
  );
}

/**
 * The install guide has no secrets. The zip itself is not on this path.
 * Signed-out staff can open the steps before they have an account handy.
 */
export function isExtensionHelpPath(pathname: string) {
  return pathname === "/help/extension" || pathname.startsWith("/help/extension/");
}

/** Version and build date only, so the extension can compare without a session cookie. */
export function isExtensionVersionPath(pathname: string) {
  return pathname === "/api/extension/version";
}

/** The unguessable client invoice link. No session cookie. */
export function isClientInvoicePath(pathname: string) {
  return pathname.startsWith("/v/");
}

/** The unguessable client quotation link. No session cookie. */
export function isClientQuotationPath(pathname: string) {
  return pathname.startsWith("/q/");
}

/**
 * Stripe posts here with a signature, not a session cookie.
 * Any other `/api/stripe` path stays behind login.
 */
export function isStripeWebhookPath(pathname: string) {
  return pathname === "/api/stripe/webhook";
}

export function safeNextPath(pathname: string) {
  if (!pathname.startsWith("/") || pathname.startsWith("//")) return "/clients";
  const path = pathname.split("?")[0] ?? pathname;
  if (
    path.startsWith("/login") ||
    path.startsWith("/set-password") ||
    path.startsWith("/session")
  ) {
    return "/clients";
  }
  return path;
}

/**
 * Where to send someone after the session cookie is cleared.
 * Only sign-in and the set-password link are allowed. Anything else goes to sign-in.
 */
export function safeResumePath(value: string | null) {
  if (!value) return "/login";
  let url: URL;
  try {
    url = new URL(value, "http://ulixdesk.local");
  } catch {
    return "/login";
  }
  if (url.origin !== "http://ulixdesk.local") return "/login";
  if (url.pathname !== "/login" && url.pathname !== "/set-password") return "/login";
  return `${url.pathname}${url.search}`;
}

/**
 * Pages without a valid session cookie redirect to sign-in.
 * The extension API routes stay open here so they can accept a bearer token
 * and answer 401 themselves. A signature check is not a database lookup:
 * a cookie that was revoked still passes this gate and fails in the layout.
 */
/** API routes that answer without a session cookie. Bearer or extension sign-in handles them. */
export function isTokenApiPath(pathname: string) {
  return (
    pathname === "/api/projects" ||
    pathname === "/api/timer" ||
    pathname === "/api/timer/start" ||
    pathname === "/api/timer/stop" ||
    pathname === "/api/timer/heartbeat" ||
    pathname === "/api/timer/note" ||
    pathname === "/api/extension/session" ||
    pathname === "/api/extension/session/refresh" ||
    pathname === "/api/extension/session/revoke" ||
    /^\/api\/planner\/cards\/[^/]+\/complete$/.test(pathname)
  );
}

export function sessionGate(input: {
  pathname: string;
  hasValidSession: boolean;
  isTokenApi: boolean;
}): { type: "allow" } | { type: "redirect"; to: string } {
  if (isPublicPath(input.pathname) || input.isTokenApi) return { type: "allow" };
  if (input.hasValidSession) return { type: "allow" };
  const next = safeNextPath(input.pathname);
  const params = new URLSearchParams();
  // `/` is the role home. Every other page, including Clients, is remembered.
  if (next !== "/") params.set("next", next);
  const query = params.toString();
  return { type: "redirect", to: query ? `/login?${query}` : "/login" };
}
