import { plannerTokenKeyStatus } from "@/lib/planner-token-key";

export const GMAIL_OAUTH_SCOPES = "https://www.googleapis.com/auth/gmail.readonly openid email";
export const GMAIL_CSRF_COOKIE = "ulixdesk_gmail_oauth";
export const GMAIL_CSRF_MAX_AGE = 10 * 60;
export const GMAIL_STALE_MS = 5 * 60 * 1000;
export const GMAIL_SOURCE = "GMAIL";
export const GMAIL_TOKEN_REFRESH_SKEW_MS = 60 * 1000;

export type GmailFilterMode = "ALL_INBOX" | "PRIMARY" | "STARRED" | "LABEL";
export type GmailAccountStatus = "CONNECTED" | "NEEDS_RECONNECT";

function envValue(name: string) {
  return (process.env[name] ?? "").trim();
}

/** Mock Gmail is for local tests only. Staging and production ignore the flag. */
export function gmailMockEnabled() {
  if (process.env.ULIXDESK_GMAIL_MOCK !== "1") return false;
  const environment = envValue("ULIXDESK_ENVIRONMENT");
  if (environment === "production" || environment === "staging") return false;
  return environment === "test" || environment === "development" || process.env.VITEST === "true";
}

export function googleOAuthClientId() {
  return envValue("GOOGLE_OAUTH_CLIENT_ID");
}

export function googleOAuthClientSecret() {
  return envValue("GOOGLE_OAUTH_CLIENT_SECRET");
}

/**
 * Connect is available when tokens can be sealed and either Google OAuth is
 * configured or the test mock is on. Missing values never throw.
 */
export function gmailSignInConfigured() {
  if (plannerTokenKeyStatus() !== "ok") return false;
  if (gmailMockEnabled()) return true;
  return Boolean(googleOAuthClientId() && googleOAuthClientSecret());
}

/**
 * Test-only preview of the unconfigured notice while the e2e server still has
 * mock credentials. Production and staging ignore the query flag.
 */
export function gmailUnconfiguredPreview(flag: string | undefined) {
  if (flag !== "unconfigured") return false;
  const environment = envValue("ULIXDESK_ENVIRONMENT");
  return environment === "test" || environment === "development" || process.env.VITEST === "true";
}
