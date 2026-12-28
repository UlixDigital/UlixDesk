import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { createTestUser } from "@/lib/test-actor";
import {
  createPlannerBoard,
  createPlannerList,
  deletePlannerInboxItem,
  listPlannerInbox,
  movePlannerInboxItemToList,
} from "@/lib/planner";
import {
  completePlannerGmailOAuth,
  disconnectPlannerGmailAccount,
  listPlannerGmailAccounts,
  readPlannerGmailEmail,
  syncPlannerGmailAccount,
  syncPlannerGmailAccounts,
  syncUnsyncedPlannerGmail,
  updatePlannerGmailFilter,
  upsertPlannerGmailAccount,
} from "@/lib/planner-gmail";
import { setGmailProviderForTests } from "@/lib/planner-gmail-provider";
import { openPlannerToken } from "@/lib/planner-token-crypto";

beforeEach(async () => {
  setGmailProviderForTests(null);
  await resetTestDatabase();
});

afterAll(async () => {
  setGmailProviderForTests(null);
  await prisma.$disconnect();
});

async function connect(actor: { id: string; role: string }, email: string) {
  const completed = await completePlannerGmailOAuth({
    actor,
    code: `mock:${email}`,
    redirectUri: "http://127.0.0.1/api/planner/gmail/callback",
  });
  expect(completed.ok).toBe(true);
  const accounts = await listPlannerGmailAccounts(actor);
  const account = accounts.find((row) => row.email === email);
  expect(account).toBeTruthy();
  return account!;
}

describe("gmail account upsert and tokens", () => {
  it("stores sealed tokens, preserves filters on reconnect, and never returns plaintext", async () => {
    const member = await createTestUser("member", "gmail-member@ulix.test");
    const first = await connect(member, "anupa@ulixdigital.com");
    expect((await updatePlannerGmailFilter({ actor: member, accountId: first.id, filterMode: "STARRED" })).ok).toBe(true);
    const again = await connect(member, "anupa@ulixdigital.com");
    expect(again.id).toBe(first.id);
    expect(again.filterMode).toBe("STARRED");
    const stored = await prisma.plannerGmailAccount.findUniqueOrThrow({ where: { id: first.id } });
    expect(stored.accessTokenCipher).not.toContain("mock-access");
    expect(stored.refreshTokenCipher).not.toContain("mock-refresh");
    expect(openPlannerToken(stored.accessTokenNonce, stored.accessTokenCipher)).toContain("mock-access");
    expect(JSON.stringify(await listPlannerGmailAccounts(member))).not.toContain("mock-access");
  });
});

describe("gmail sync, filters, dismiss, and move", () => {
  it("imports primary mail, skips duplicates, and never reimports dismissed or moved messages", async () => {
    const member = await createTestUser("member", "gmail-sync@ulix.test");
    const account = await connect(member, "anupa@ulixdigital.com");
    expect(account.filterMode).toBe("ALL_INBOX");
    expect(
      (await updatePlannerGmailFilter({ actor: member, accountId: account.id, filterMode: "PRIMARY" })).ok,
    ).toBe(true);
    expect((await syncPlannerGmailAccount({ actor: member, accountId: account.id })).ok).toBe(true);
    let inbox = await listPlannerInbox(member);
    expect(inbox.map((item) => item.title)).toEqual(["Ulix launch checklist", "Starred follow-up"]);
    expect(inbox[0]?.accountDomain).toBe("ulixdigital.com");
    expect((await syncPlannerGmailAccount({ actor: member, accountId: account.id })).ok).toBe(true);
    expect(await listPlannerInbox(member)).toHaveLength(2);

    const dismissed = inbox.find((item) => item.title === "Ulix launch checklist")!;
    expect((await deletePlannerInboxItem({ actor: member, itemId: dismissed.id })).ok).toBe(true);
    expect((await syncPlannerGmailAccount({ actor: member, accountId: account.id })).ok).toBe(true);
    inbox = await listPlannerInbox(member);
    expect(inbox.map((item) => item.title)).toEqual(["Starred follow-up"]);

    const board = await createPlannerBoard({ actor: member, title: "Mail board" });
    if (!board.ok) return;
    const list = await createPlannerList({ actor: member, boardId: board.board.id, title: "Doing" });
    if (!list.ok) return;
    const moving = inbox[0]!;
    const moved = await movePlannerInboxItemToList({ actor: member, itemId: moving.id, listId: list.list.id });
    expect(moved.ok).toBe(true);
    if (!moved.ok) return;
    expect(moved.card.title).toBe("Starred follow-up");
    expect((moved.card.shortDescription ?? "").length).toBeLessThanOrEqual(100);
    expect((await syncPlannerGmailAccount({ actor: member, accountId: account.id })).ok).toBe(true);
    expect(await listPlannerInbox(member)).toEqual([]);
  });

  it("honours Starred and Label filters", async () => {
    const member = await createTestUser("member", "gmail-filter@ulix.test");
    const account = await connect(member, "anupa@ulixdigital.com");
    expect((await updatePlannerGmailFilter({ actor: member, accountId: account.id, filterMode: "STARRED" })).ok).toBe(
      true,
    );
    expect((await syncPlannerGmailAccount({ actor: member, accountId: account.id })).ok).toBe(true);
    expect((await listPlannerInbox(member)).map((item) => item.title)).toEqual(["Starred follow-up"]);

    await prisma.plannerInboxItem.deleteMany({ where: { userId: member.id } });
    await prisma.plannerInboxDismissed.deleteMany({ where: { userId: member.id } });
    expect(
      (await updatePlannerGmailFilter({ actor: member, accountId: account.id, filterMode: "LABEL", filterLabel: "" })).ok,
    ).toBe(false);
    expect(
      (
        await updatePlannerGmailFilter({
          actor: member,
          accountId: account.id,
          filterMode: "LABEL",
          filterLabel: "To-Do",
        })
      ).ok,
    ).toBe(true);
    expect((await syncPlannerGmailAccount({ actor: member, accountId: account.id })).ok).toBe(true);
    expect((await listPlannerInbox(member)).map((item) => item.title)).toEqual(["Labelled to-do"]);
  });
});

describe("token refresh and reconnect", () => {
  it("refreshes an expired access token and marks invalid_grant as reconnect needed", async () => {
    const member = await createTestUser("member", "gmail-refresh@ulix.test");
    const expiring = await connect(member, "expire@ulix.test");
    const before = await prisma.plannerGmailAccount.findUniqueOrThrow({ where: { id: expiring.id } });
    expect(before.tokenExpiresAt && before.tokenExpiresAt.getTime() < Date.now()).toBe(true);
    expect((await syncPlannerGmailAccount({ actor: member, accountId: expiring.id })).ok).toBe(true);
    const after = await prisma.plannerGmailAccount.findUniqueOrThrow({ where: { id: expiring.id } });
    expect(after.tokenExpiresAt && after.tokenExpiresAt.getTime() > Date.now()).toBe(true);
    expect((await listPlannerInbox(member)).map((item) => item.title)).toEqual(["Token refresh check"]);

    const revoked = await connect(member, "revoked@ulix.test");
    await prisma.plannerGmailAccount.update({
      where: { id: revoked.id },
      data: { tokenExpiresAt: new Date(0) },
    });
    const failed = await syncPlannerGmailAccount({ actor: member, accountId: revoked.id });
    expect(failed.ok).toBe(false);
    const marked = await prisma.plannerGmailAccount.findUniqueOrThrow({ where: { id: revoked.id } });
    expect(marked.status).toBe("NEEDS_RECONNECT");
    expect((await listPlannerGmailAccounts(member)).find((row) => row.id === revoked.id)?.status).toBe("NEEDS_RECONNECT");
  });
});

describe("gmail privacy isolation", () => {
  it("hides one member's Gmail accounts and inbox from every other role, including owners and admins", async () => {
    const owner = await createTestUser("owner", "gmail-owner@ulix.test");
    const admin = await createTestUser("admin", "gmail-admin@ulix.test");
    const member = await createTestUser("member", "gmail-private@ulix.test");
    const other = await createTestUser("member", "gmail-other@ulix.test");
    const account = await connect(member, "anupa@wsiwebenhancers.com");
    expect((await syncPlannerGmailAccounts(member)).ok).toBe(true);
    const item = (await listPlannerInbox(member))[0]!;

    for (const actor of [owner, admin, other]) {
      expect(await listPlannerGmailAccounts(actor)).toEqual([]);
      expect(await listPlannerInbox(actor)).toEqual([]);
      expect((await syncPlannerGmailAccount({ actor, accountId: account.id })).ok).toBe(false);
      expect((await updatePlannerGmailFilter({ actor, accountId: account.id, filterMode: "STARRED" })).ok).toBe(false);
      expect((await disconnectPlannerGmailAccount({ actor, accountId: account.id })).ok).toBe(false);
      expect((await deletePlannerInboxItem({ actor, itemId: item.id })).ok).toBe(false);
    }
    expect((await listPlannerGmailAccounts(member)).map((row) => row.email)).toEqual(["anupa@wsiwebenhancers.com"]);
    expect((await listPlannerInbox(member)).map((row) => row.id)).toEqual([item.id]);
  });

  it("disconnects an account, removes unmoved inbox mail, and leaves board cards", async () => {
    const member = await createTestUser("member", "gmail-disconnect@ulix.test");
    const account = await connect(member, "anupa@ulixdigital.com");
    await syncPlannerGmailAccount({ actor: member, accountId: account.id });
    const board = await createPlannerBoard({ actor: member, title: "Keep cards" });
    if (!board.ok) return;
    const list = await createPlannerList({ actor: member, boardId: board.board.id, title: "Doing" });
    if (!list.ok) return;
    const inbox = await listPlannerInbox(member);
    const moving = inbox[0]!;
    expect((await movePlannerInboxItemToList({ actor: member, itemId: moving.id, listId: list.list.id })).ok).toBe(true);
    expect((await disconnectPlannerGmailAccount({ actor: member, accountId: account.id })).ok).toBe(true);
    expect(await listPlannerGmailAccounts(member)).toEqual([]);
    expect(await listPlannerInbox(member)).toEqual([]);
    const stored = await prisma.plannerGmailAccount.findUnique({ where: { id: account.id } });
    expect(stored).toBeNull();
    const cards = await prisma.plannerCard.findMany({ where: { listId: list.list.id } });
    expect(cards.map((card) => card.title)).toEqual([moving.title]);
  });
});

describe("all inbox default and email body", () => {
  it("loads the latest All Inbox mail on first sync and stores a sanitized body", async () => {
    const member = await createTestUser("member", "gmail-all@ulix.test");
    const account = await connect(member, "anupa@ulixdigital.com");
    expect(account.filterMode).toBe("ALL_INBOX");
    expect(await listPlannerInbox(member)).toEqual([]);
    await syncUnsyncedPlannerGmail(member);
    const inbox = await listPlannerInbox(member);
    expect(inbox.map((item) => item.title)).toEqual([
      "Ulix launch checklist",
      "Starred follow-up",
      "Weekly newsletter",
    ]);
    const stored = await prisma.plannerInboxItem.findFirstOrThrow({
      where: { userId: member.id, title: "Ulix launch checklist" },
    });
    expect(stored.emailBody).toContain("homepage copy");
    expect(stored.emailBody).toContain('href="https://ulix.example/checklist"');
    expect(stored.emailBody).toContain('target="_blank"');
    expect(stored.emailBody).toContain('rel="noopener noreferrer"');
    expect(stored.emailBody?.toLowerCase()).not.toContain("<script");
    expect(stored.emailBody?.toLowerCase()).not.toContain("onerror");
    expect(stored.emailBody?.toLowerCase()).not.toContain("onload");
    expect(stored.emailBody?.toLowerCase()).not.toContain("javascript:");
    const again = await syncPlannerGmailAccount({ actor: member, accountId: account.id });
    expect(again.ok && again.imported).toBe(0);
    expect(await listPlannerInbox(member)).toHaveLength(3);
  });

  it("fetches a missing body on demand for the owner and refuses every other user", async () => {
    const member = await createTestUser("member", "gmail-body@ulix.test");
    const other = await createTestUser("member", "gmail-body-other@ulix.test");
    const owner = await createTestUser("owner", "gmail-body-owner@ulix.test");
    const account = await connect(member, "anupa@ulixdigital.com");
    expect((await syncPlannerGmailAccount({ actor: member, accountId: account.id })).ok).toBe(true);
    const item = await prisma.plannerInboxItem.findFirstOrThrow({
      where: { userId: member.id, externalId: "ulix-primary-1" },
    });
    await prisma.plannerInboxItem.update({ where: { id: item.id }, data: { emailBody: null } });

    const read = await readPlannerGmailEmail({ actor: member, itemId: item.id });
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.email.bodyHtml).toContain("Open checklist");
    expect(read.email.bodyHtml.toLowerCase()).not.toContain("<script");
    expect(read.email.bodyHtml.toLowerCase()).not.toContain("javascript:");
    const cached = await prisma.plannerInboxItem.findUniqueOrThrow({ where: { id: item.id } });
    expect(cached.emailBody).toContain("Open checklist");

    for (const actor of [other, owner]) {
      const denied = await readPlannerGmailEmail({ actor, itemId: item.id });
      expect(denied.ok).toBe(false);
      if (denied.ok) return;
      expect(denied.status).toBe(403);
      expect(JSON.stringify(denied)).not.toContain("Open checklist");
    }
    const missing = await readPlannerGmailEmail({ actor: member, itemId: "missing-email" });
    expect(missing.ok).toBe(false);
    if (missing.ok) return;
    expect(missing.status).toBe(404);
  });
});

describe("manual upsert helper", () => {
  it("rejects another user's account id", async () => {
    const member = await createTestUser("member", "gmail-upsert@ulix.test");
    const other = await createTestUser("member", "gmail-upsert-other@ulix.test");
    const saved = await upsertPlannerGmailAccount({
      actor: member,
      email: "pat@ulixdigital.com",
      accessToken: "access",
      refreshToken: "refresh",
      expiresAt: new Date(Date.now() + 3600_000),
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    expect((await disconnectPlannerGmailAccount({ actor: other, accountId: saved.account.id })).ok).toBe(false);
  });
});
