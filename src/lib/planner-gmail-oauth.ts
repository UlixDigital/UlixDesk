import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { GMAIL_CSRF_MAX_AGE } from "@/lib/planner-gmail-config";

export type GmailOAuthState = {
  userId: string;
  nonce: string;
  exp: number;
};

function stateSecret() {
  const secret = process.env.ULIXDESK_SESSION_SECRET ?? "";
  if (secret.length < 32) throw new Error("ULIXDESK_SESSION_SECRET is missing.");
  return secret;
}

function encode(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decode(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

function sign(body: string) {
  return createHmac("sha256", stateSecret()).update(body).digest("base64url");
}

function signaturesMatch(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createGmailOAuthNonce() {
  return randomBytes(24).toString("base64url");
}

export function signGmailOAuthState(input: { userId: string; nonce: string; now?: number }) {
  const payload: GmailOAuthState = {
    userId: input.userId,
    nonce: input.nonce,
    exp: (input.now ?? Date.now()) + GMAIL_CSRF_MAX_AGE * 1000,
  };
  const body = encode(JSON.stringify(payload));
  return `${body}.${sign(body)}`;
}

export function verifyGmailOAuthState(state: string, now = Date.now()): GmailOAuthState | null {
  const separator = state.lastIndexOf(".");
  if (separator <= 0) return null;
  const body = state.slice(0, separator);
  const signature = state.slice(separator + 1);
  if (!body || !signature || !signaturesMatch(signature, sign(body))) return null;
  try {
    const parsed = JSON.parse(decode(body)) as Partial<GmailOAuthState>;
    if (typeof parsed.userId !== "string" || !parsed.userId) return null;
    if (typeof parsed.nonce !== "string" || !parsed.nonce) return null;
    if (typeof parsed.exp !== "number" || parsed.exp < now) return null;
    return { userId: parsed.userId, nonce: parsed.nonce, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function gmailOAuthNoncesMatch(left: string, right: string) {
  return signaturesMatch(left, right);
}
