import { describe, expect, it } from "vitest";
import { popupCopy } from "./copy";
import { describeSignIn, presentSignInError, serverUrlForSignIn } from "./sign-in-state";
import { PRODUCTION_ORIGIN, STAGING_ORIGIN, originForPreset, presetForOrigin } from "./server-url";

describe("extension sign-in", () => {
  it("defaults to production and can point at staging or a custom origin", () => {
    expect(PRODUCTION_ORIGIN).toBe("https://desk.ulixdigital.com");
    expect(STAGING_ORIGIN).toBe("https://staging.desk.ulixdigital.com");
    expect(presetForOrigin(PRODUCTION_ORIGIN)).toBe("production");
    expect(presetForOrigin(STAGING_ORIGIN)).toBe("staging");
    expect(presetForOrigin("http://127.0.0.1:3000")).toBe("custom");
    expect(originForPreset("production", "")).toBe(PRODUCTION_ORIGIN);
    expect(originForPreset("staging", "")).toBe(STAGING_ORIGIN);
    expect(originForPreset("custom", " http://127.0.0.1:3000 ")).toBe("http://127.0.0.1:3000");
  });

  it("uses the same empty-field copy as the web sign-in form", () => {
    expect(describeSignIn({ serverUrl: PRODUCTION_ORIGIN, email: "  ", password: "secret" })).toEqual({
      ok: false,
      message: popupCopy.emailRequired,
    });
    expect(describeSignIn({ serverUrl: PRODUCTION_ORIGIN, email: "not-an-email", password: "secret" })).toEqual({
      ok: false,
      message: popupCopy.emailInvalid,
    });
    expect(describeSignIn({ serverUrl: PRODUCTION_ORIGIN, email: "owner@ulix.test", password: "" })).toEqual({
      ok: false,
      message: popupCopy.passwordRequired,
    });
    expect(describeSignIn({ serverUrl: "notaurl", email: "owner@ulix.test", password: "secret" })).toEqual({
      ok: false,
      message: popupCopy.signInUnavailable,
    });
    expect(describeSignIn({ serverUrl: "", email: "owner@ulix.test", password: "secret" })).toEqual({
      ok: false,
      message: popupCopy.signInUnavailable,
    });
    expect(
      describeSignIn({
        serverUrl: "http://127.0.0.1:3000/",
        email: " Owner@Ulix.Test ",
        password: "local-secret",
      }),
    ).toEqual({ ok: true, serverUrl: "http://127.0.0.1:3000", email: "owner@ulix.test" });
  });

  it("signs in to the baked server and ignores a previously stored custom URL", () => {
    expect(serverUrlForSignIn("http://127.0.0.1:9", PRODUCTION_ORIGIN)).toBe(PRODUCTION_ORIGIN);
    expect(serverUrlForSignIn(STAGING_ORIGIN, PRODUCTION_ORIGIN)).toBe(PRODUCTION_ORIGIN);
    expect(serverUrlForSignIn("notaurl", "http://127.0.0.1:3000/")).toBe("http://127.0.0.1:3000");
    expect(serverUrlForSignIn("http://127.0.0.1:9", "")).toBe("");
    expect(serverUrlForSignIn("http://127.0.0.1:9", "notaurl")).toBe("");
    expect(serverUrlForSignIn("", "")).toBe("");
  });

  it("does not tell the sign-in form to choose a server", () => {
    expect(presentSignInError(popupCopy.invalidUrlBody)).toBe(popupCopy.signInUnavailable);
    expect(presentSignInError(popupCopy.unreachableBody)).toBe(popupCopy.signInUnreachable);
    expect(presentSignInError(popupCopy.unreachableTitle)).toBe(popupCopy.signInUnreachable);
    expect(presentSignInError(popupCopy.unexpectedBody)).toBe(popupCopy.signInUnexpected);
    expect(presentSignInError(popupCopy.permissionBody)).toBe(popupCopy.signInPermission);
    expect(presentSignInError("The server returned an error.")).toBe(popupCopy.signInUnavailable);
    expect(presentSignInError(popupCopy.emailRequired)).toBe(popupCopy.emailRequired);
    expect(presentSignInError("That email or password is incorrect.")).toBe(
      "That email or password is incorrect.",
    );
    for (const message of [
      popupCopy.signInUnavailable,
      popupCopy.signInUnreachable,
      popupCopy.signInUnexpected,
      popupCopy.signInPermission,
      popupCopy.signInIntro,
    ]) {
      expect(message.toLowerCase()).not.toContain("server");
    }
  });
});
