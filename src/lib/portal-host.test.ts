import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import { isPublicPath, sessionGate } from "@/lib/access-decision";
import {
  isSupportHost,
  rewriteSupportPath,
  supportHostDecision,
} from "@/lib/portal-host";

describe("support host routing", () => {
  it("detects support and staging support hosts", () => {
    expect(isSupportHost("support.ulixdigital.com")).toBe(true);
    expect(isSupportHost("support.ulixdigital.com:443")).toBe(true);
    expect(isSupportHost("staging.support.ulixdigital.com")).toBe(true);
    expect(isSupportHost("desk.ulixdigital.com")).toBe(false);
    expect(isSupportHost("staging.desk.ulixdigital.com")).toBe(false);
    expect(isSupportHost("127.0.0.1:3000")).toBe(false);
  });

  it("rewrites clean portal paths", () => {
    expect(rewriteSupportPath("/")).toBe("/portal");
    expect(rewriteSupportPath("/login")).toBe("/portal/login");
    expect(rewriteSupportPath("/invite/abc")).toBe("/portal/invite/abc");
    expect(rewriteSupportPath("/new")).toBe("/portal/new");
    expect(rewriteSupportPath("/tickets/t1")).toBe("/portal/tickets/t1");
    expect(rewriteSupportPath("/tickets")).toBe("/portal");
    expect(rewriteSupportPath("/tickets/")).toBe("/portal");
    expect(rewriteSupportPath("/portal")).toBeNull();
  });

  it("blocks staff routes on the support host", () => {
    expect(supportHostDecision("/dashboard")).toEqual({ type: "not-found", api: false });
    expect(supportHostDecision("/desk")).toEqual({ type: "not-found", api: false });
    expect(supportHostDecision("/my-desk")).toEqual({ type: "not-found", api: false });
    expect(supportHostDecision("/api/desk/tickets")).toEqual({ type: "not-found", api: true });
    expect(supportHostDecision("/api/portal/tickets")).toEqual({ type: "allow" });
    expect(supportHostDecision("/portal/login")).toEqual({ type: "allow" });
    expect(supportHostDecision("/")).toEqual({ type: "rewrite", pathname: "/portal" });
  });

  it("lets portal paths through without a staff session", () => {
    expect(isPublicPath("/portal")).toBe(true);
    expect(isPublicPath("/portal/login")).toBe(true);
    expect(isPublicPath("/api/portal/tickets")).toBe(true);
    expect(sessionGate({ pathname: "/portal", hasValidSession: false, isTokenApi: false })).toEqual({
      type: "allow",
    });
  });

  it.each(["support.ulixdigital.com", "staging.support.ulixdigital.com"])(
    "sends bare /tickets on %s to the portal, not staff sign-in",
    async (host) => {
      for (const pathname of ["/tickets", "/tickets/"]) {
        const response = await middleware(new NextRequest(`http://${host}${pathname}`, { headers: { host } }));
        expect(response.headers.get("location")).toBeNull();
        const target = new URL(response.headers.get("x-middleware-rewrite") ?? "http://missing");
        expect(target.pathname.replace(/\/$/, "")).toBe("/portal");
      }
    },
  );

  it("rewrites and blocks in middleware on support hosts", async () => {
    const home = await middleware(
      new NextRequest("http://support.ulixdigital.com/", {
        headers: { host: "support.ulixdigital.com" },
      }),
    );
    expect(home.status).toBe(200);
    expect(home.headers.get("x-middleware-rewrite") ?? "").toContain("/portal");

    const staff = await middleware(
      new NextRequest("http://support.ulixdigital.com/desk", {
        headers: { host: "support.ulixdigital.com" },
      }),
    );
    expect(staff.status).toBe(404);

    const staffApi = await middleware(
      new NextRequest("http://staging.support.ulixdigital.com/api/desk/tickets", {
        headers: { host: "staging.support.ulixdigital.com" },
      }),
    );
    expect(staffApi.status).toBe(404);

    const localPortal = await middleware(
      new NextRequest("http://127.0.0.1:3000/portal/login", {
        headers: { host: "127.0.0.1:3000" },
      }),
    );
    expect(localPortal.status).toBe(200);
  });
});
