import { popupCopy } from "./copy";
import { normalizeServerUrl } from "./server-url";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Popup sign-in always targets the URL baked into the extension.
 * The previously saved server URL is ignored, including when the bake is
 * empty, so an old custom server cannot receive the password.
 */
export function serverUrlForSignIn(_stored: string, baked: string) {
  const parsed = normalizeServerUrl(baked);
  return parsed.ok ? parsed.origin : "";
}

/** Copy shown on the sign-in form. It does not tell the person to pick a server. */
export function presentSignInError(message: string) {
  if (message === popupCopy.permissionBody) return popupCopy.signInPermission;
  if (message === popupCopy.unexpectedBody) return popupCopy.signInUnexpected;
  if (message === popupCopy.unreachableBody || message === popupCopy.unreachableTitle) {
    return popupCopy.signInUnreachable;
  }
  if (/server/i.test(message)) return popupCopy.signInUnavailable;
  return message;
}

export function describeSignIn(input: { serverUrl: string; email: string; password: string }):
  | { ok: true; serverUrl: string; email: string }
  | { ok: false; message: string } {
  const parsed = normalizeServerUrl(input.serverUrl);
  if (!parsed.ok) return { ok: false, message: popupCopy.signInUnavailable };
  const email = input.email.trim().toLowerCase();
  if (!email) return { ok: false, message: popupCopy.emailRequired };
  if (email.length > 200 || !EMAIL_PATTERN.test(email)) {
    return { ok: false, message: popupCopy.emailInvalid };
  }
  if (!input.password) return { ok: false, message: popupCopy.passwordRequired };
  return { ok: true, serverUrl: parsed.origin, email };
}
