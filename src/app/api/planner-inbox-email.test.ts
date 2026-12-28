import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/planner/inbox/[itemId]/email/route";
import { apiCodes } from "@/lib/api-errors";
import { prisma } from "@/lib/db";
import { plannerCopy } from "@/lib/planner-copy";
import { completePlannerGmailOAuth, syncPlannerGmailAccount } from "@/lib/planner-gmail";
import { setGmailProviderForTests } from "@/lib/planner-gmail-provider";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { signInAs } from "@/lib/test-actor";

beforeEach(async () => {
  setGmailProviderForTests(null);
  await resetTestDatabase();
});

afterAll(async () => {
  setGmailProviderForTests(null);
  await prisma.$disconnect();
});

function call(itemId: string, cookie?: string) {
  const headers = new Headers({ host: "127.0.0.1:3000", accept: "application/json" });
  if (cookie) headers.set("cookie", `${SESSION_COOKIE}=${cookie}`);
  return GET(new Request(`http://127.0.0.1:3000/api/planner/inbox/${itemId}/email`, { headers }), {
    params: Promise.resolve({ itemId }),
  });
}

describe("GET /api/planner/inbox/[itemId]/email", () => {
  it("returns a sanitized body to the owner, caches a fallback, and blocks other users", async () => {
    const member = await signInAs("member", "inbox-email-member@ulix.test");
    const other = await signInAs("member", "inbox-email-other@ulix.test");
    const connected = await completePlannerGmailOAuth({
      actor: member.user,
      code: "mock:anupa@ulixdigital.com",
      redirectUri: "http://127.0.0.1:3000/api/planner/gmail/callback",
    });
    expect(connected.ok).toBe(true);
    const account = await prisma.plannerGmailAccount.findFirstOrThrow({ where: { userId: member.user.id } });
    expect(account.filterMode).toBe("ALL_INBOX");
    expect((await syncPlannerGmailAccount({ actor: member.user, accountId: account.id })).ok).toBe(true);
    const item = await prisma.plannerInboxItem.findFirstOrThrow({
      where: { userId: member.user.id, externalId: "ulix-primary-1" },
    });
    await prisma.plannerInboxItem.update({ where: { id: item.id }, data: { emailBody: null } });

    const anonymous = await call(item.id);
    expect(anonymous.status).toBe(401);

    const denied = await call(item.id, other.cookie);
    expect(denied.status).toBe(403);
    const deniedBody = await denied.json();
    expect(deniedBody).toEqual({ error: plannerCopy.inboxDenied, code: apiCodes.FORBIDDEN });
    expect(JSON.stringify(deniedBody)).not.toContain("checklist");
    expect((await prisma.plannerInboxItem.findUniqueOrThrow({ where: { id: item.id } })).emailBody).toBeNull();

    const missing = await call("missing-email", member.cookie);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: plannerCopy.inboxDenied, code: apiCodes.PLANNER_NOT_FOUND });

    const loaded = await call(item.id, member.cookie);
    expect(loaded.status).toBe(200);
    const payload = await loaded.json();
    expect(payload.email.subject).toBe("Ulix launch checklist");
    expect(payload.email.bodyHtml).toContain("Open checklist");
    expect(payload.email.bodyHtml).toContain('target="_blank"');
    expect(payload.email.bodyHtml).toContain('rel="noopener noreferrer"');
    expect(String(payload.email.bodyHtml).toLowerCase()).not.toContain("<script");
    expect(String(payload.email.bodyHtml).toLowerCase()).not.toContain("onerror");
    expect(String(payload.email.bodyHtml).toLowerCase()).not.toContain("javascript:");
    const cached = await prisma.plannerInboxItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(cached.emailBody).toContain("Open checklist");
  });
});