import { prisma } from "@/lib/db";
import type { PlannerActor } from "@/lib/planner-access";
import { PLANNER_DESCRIPTION_MAX, plannerCopy } from "@/lib/planner-copy";
import {
  GMAIL_SOURCE,
  GMAIL_STALE_MS,
  GMAIL_TOKEN_REFRESH_SKEW_MS,
  gmailSignInConfigured,
  type GmailAccountStatus,
  type GmailFilterMode,
} from "@/lib/planner-gmail-config";
import { gmailHtmlToPlainText, sanitizeGmailBody } from "@/lib/planner-gmail-html";
import { getGmailProvider } from "@/lib/planner-gmail-provider";
import {
  gmailAccountDomain,
  gmailFilterQuery,
  gmailInboxTitle,
  gmailOpenUrl,
  truncateGmailSnippet,
  validateGmailFilter,
} from "@/lib/planner-gmail-query";
import { openPlannerToken, sealPlannerToken } from "@/lib/planner-token-crypto";

export type PlannerGmailAccountRecord = {
  id: string;
  email: string;
  domain: string;
  filterMode: GmailFilterMode;
  filterLabel: string | null;
  status: GmailAccountStatus;
  lastSyncedAt: Date | null;
  lastError: string | null;
};

export type PlannerGmailResult<T> = { ok: true } & T | { ok: false; error: string };

const inflightSync = new Map<string, Promise<void>>();

function asFilterMode(value: string): GmailFilterMode {
  if (value === "ALL_INBOX" || value === "PRIMARY" || value === "STARRED" || value === "LABEL") return value;
  return "ALL_INBOX";
}

function asStatus(value: string): GmailAccountStatus {
  return value === "NEEDS_RECONNECT" ? "NEEDS_RECONNECT" : "CONNECTED";
}

function toAccount(row: {
  id: string;
  email: string;
  filterMode: string;
  filterLabel: string | null;
  status: string;
  lastSyncedAt: Date | null;
  lastError: string | null;
}): PlannerGmailAccountRecord {
  return {
    id: row.id,
    email: row.email,
    domain: gmailAccountDomain(row.email),
    filterMode: asFilterMode(row.filterMode),
    filterLabel: row.filterLabel,
    status: asStatus(row.status),
    lastSyncedAt: row.lastSyncedAt,
    lastError: row.lastError,
  };
}

async function loadOwnAccount(actor: PlannerActor, accountId: string) {
  return prisma.plannerGmailAccount.findFirst({
    where: { id: accountId, userId: actor.id },
  });
}

async function nextInboxPosition(userId: string) {
  const last = await prisma.plannerInboxItem.findFirst({
    where: { userId },
    orderBy: { position: "desc" },
    select: { position: true },
  });
  return (last?.position ?? -1) + 1;
}

export async function rememberPlannerInboxExternal(input: {
  userId: string;
  source: string;
  externalId: string;
}) {
  await prisma.plannerInboxDismissed.upsert({
    where: {
      userId_source_externalId: {
        userId: input.userId,
        source: input.source,
        externalId: input.externalId,
      },
    },
    update: {},
    create: {
      userId: input.userId,
      source: input.source,
      externalId: input.externalId,
    },
  });
}

export async function listPlannerGmailAccounts(actor: PlannerActor): Promise<PlannerGmailAccountRecord[]> {
  const rows = await prisma.plannerGmailAccount.findMany({
    where: { userId: actor.id },
    orderBy: { email: "asc" },
  });
  return rows.map(toAccount);
}

export async function upsertPlannerGmailAccount(input: {
  actor: PlannerActor;
  email: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date | null;
}): Promise<PlannerGmailResult<{ account: PlannerGmailAccountRecord }>> {
  const email = input.email.trim().toLowerCase();
  if (!email) return { ok: false, error: plannerCopy.gmailConnectError };
  const access = sealPlannerToken(input.accessToken);
  const refresh = sealPlannerToken(input.refreshToken);
  const saved = await prisma.plannerGmailAccount.upsert({
    where: { userId_email: { userId: input.actor.id, email } },
    update: {
      accessTokenCipher: access.cipher,
      accessTokenNonce: access.nonce,
      refreshTokenCipher: refresh.cipher,
      refreshTokenNonce: refresh.nonce,
      tokenExpiresAt: input.expiresAt,
      status: "CONNECTED",
      lastError: null,
    },
    create: {
      userId: input.actor.id,
      email,
      accessTokenCipher: access.cipher,
      accessTokenNonce: access.nonce,
      refreshTokenCipher: refresh.cipher,
      refreshTokenNonce: refresh.nonce,
      tokenExpiresAt: input.expiresAt,
      filterMode: "ALL_INBOX",
      status: "CONNECTED",
    },
  });
  return { ok: true, account: toAccount(saved) };
}

export async function updatePlannerGmailFilter(input: {
  actor: PlannerActor;
  accountId: string;
  filterMode: string;
  filterLabel?: string | null;
}): Promise<PlannerGmailResult<{ account: PlannerGmailAccountRecord }>> {
  const account = await loadOwnAccount(input.actor, input.accountId);
  if (!account) return { ok: false, error: plannerCopy.gmailAccountDenied };
  const filter = validateGmailFilter({ filterMode: input.filterMode, filterLabel: input.filterLabel });
  if (!filter.ok) return filter;
  const updated = await prisma.plannerGmailAccount.update({
    where: { id: account.id },
    data: { filterMode: filter.filterMode, filterLabel: filter.filterLabel },
  });
  return { ok: true, account: toAccount(updated) };
}

export async function disconnectPlannerGmailAccount(input: {
  actor: PlannerActor;
  accountId: string;
}): Promise<PlannerGmailResult<{ accountId: string }>> {
  const account = await loadOwnAccount(input.actor, input.accountId);
  if (!account) return { ok: false, error: plannerCopy.gmailAccountDenied };
  await prisma.$transaction(async (tx) => {
    await tx.plannerInboxItem.deleteMany({
      where: { userId: input.actor.id, gmailAccountId: account.id },
    });
    await tx.plannerGmailAccount.deleteMany({
      where: { id: account.id, userId: input.actor.id },
    });
  });
  return { ok: true, accountId: account.id };
}

async function markNeedsReconnect(accountId: string, userId: string, lastError: string) {
  await prisma.plannerGmailAccount.updateMany({
    where: { id: accountId, userId },
    data: { status: "NEEDS_RECONNECT", lastError },
  });
}

async function persistAccessToken(accountId: string, userId: string, accessToken: string, expiresAt: Date | null) {
  const sealed = sealPlannerToken(accessToken);
  await prisma.plannerGmailAccount.updateMany({
    where: { id: accountId, userId },
    data: {
      accessTokenCipher: sealed.cipher,
      accessTokenNonce: sealed.nonce,
      tokenExpiresAt: expiresAt,
      status: "CONNECTED",
      lastError: null,
    },
  });
}

async function accessTokenForAccount(account: {
  id: string;
  userId: string;
  accessTokenCipher: string;
  accessTokenNonce: string;
  refreshTokenCipher: string;
  refreshTokenNonce: string;
  tokenExpiresAt: Date | null;
}): Promise<{ ok: true; accessToken: string } | { ok: false; revoked: boolean; error: string }> {
  const access = openPlannerToken(account.accessTokenNonce, account.accessTokenCipher);
  const refresh = openPlannerToken(account.refreshTokenNonce, account.refreshTokenCipher);
  if (!refresh) {
    await markNeedsReconnect(account.id, account.userId, plannerCopy.reconnectNeeded);
    return { ok: false, revoked: true, error: plannerCopy.reconnectNeeded };
  }
  const expiresAt = account.tokenExpiresAt?.getTime() ?? 0;
  const stale = !access || expiresAt - Date.now() <= GMAIL_TOKEN_REFRESH_SKEW_MS;
  if (!stale && access) return { ok: true, accessToken: access };
  const refreshed = await getGmailProvider().refreshAccessToken(refresh);
  if (!refreshed.ok) {
    if (refreshed.revoked) await markNeedsReconnect(account.id, account.userId, refreshed.error);
    return refreshed;
  }
  await persistAccessToken(account.id, account.userId, refreshed.tokens.accessToken, refreshed.tokens.expiresAt);
  return { ok: true, accessToken: refreshed.tokens.accessToken };
}

function sanitizedMessageBody(message: { bodyHtml?: string | null; bodyText?: string | null; snippet?: string | null }) {
  return sanitizeGmailBody({
    html: message.bodyHtml,
    text: message.bodyText || message.snippet,
  });
}

async function importMessage(input: {
  userId: string;
  accountId: string;
  accountEmail: string;
  message: {
    id: string;
    threadId: string;
    subject: string;
    snippet: string;
    sender: string;
    receivedAt: Date | null;
    bodyHtml?: string | null;
    bodyText?: string | null;
  };
}) {
  const dismissed = await prisma.plannerInboxDismissed.findUnique({
    where: {
      userId_source_externalId: {
        userId: input.userId,
        source: GMAIL_SOURCE,
        externalId: input.message.id,
      },
    },
    select: { id: true },
  });
  if (dismissed) return;
  const body = sanitizedMessageBody(input.message);
  const existing = await prisma.plannerInboxItem.findFirst({
    where: { userId: input.userId, source: GMAIL_SOURCE, externalId: input.message.id },
    select: { id: true, emailBody: true },
  });
  if (existing) {
    if (existing.emailBody == null) {
      await prisma.plannerInboxItem.updateMany({
        where: { id: existing.id, userId: input.userId, emailBody: null },
        data: { emailBody: body },
      });
    }
    return;
  }
  try {
    await prisma.plannerInboxItem.create({
      data: {
        userId: input.userId,
        title: gmailInboxTitle(input.message.subject),
        shortDescription: truncateGmailSnippet(input.message.snippet),
        position: await nextInboxPosition(input.userId),
        source: GMAIL_SOURCE,
        externalId: input.message.id,
        gmailAccountId: input.accountId,
        sender: input.message.sender || null,
        receivedAt: input.message.receivedAt,
        externalUrl: gmailOpenUrl(input.accountEmail, input.message.threadId),
        accountEmail: input.accountEmail,
        emailBody: body,
      },
    });
  } catch {
    // Unique (userId, source, externalId) makes a concurrent import a no-op.
  }
}

export async function syncPlannerGmailAccount(input: {
  actor: PlannerActor;
  accountId: string;
}): Promise<PlannerGmailResult<{ imported: number }>> {
  if (!gmailSignInConfigured()) return { ok: false, error: plannerCopy.gmailNotConfigured };
  const account = await loadOwnAccount(input.actor, input.accountId);
  if (!account) return { ok: false, error: plannerCopy.gmailAccountDenied };
  if (account.status === "NEEDS_RECONNECT") return { ok: false, error: plannerCopy.reconnectNeeded };
  const token = await accessTokenForAccount(account);
  if (!token.ok) return { ok: false, error: token.error };
  const query = gmailFilterQuery(account.filterMode, account.filterLabel);
  let listed = await getGmailProvider().listMessages({ accessToken: token.accessToken, query });
  if (!listed.ok && listed.error === "expired") {
    const refreshed = await accessTokenForAccount({ ...account, tokenExpiresAt: new Date(0) });
    if (!refreshed.ok) return { ok: false, error: refreshed.error };
    listed = await getGmailProvider().listMessages({ accessToken: refreshed.accessToken, query });
    if (listed.ok) token.accessToken = refreshed.accessToken;
  }
  if (!listed.ok) {
    if (listed.revoked) await markNeedsReconnect(account.id, input.actor.id, listed.error);
    return { ok: false, error: listed.revoked ? plannerCopy.reconnectNeeded : plannerCopy.gmailSyncFailed };
  }
  let imported = 0;
  for (const row of listed.messages) {
    const detail = await getGmailProvider().getMessage({ accessToken: token.accessToken, messageId: row.id });
    if (!detail.ok) {
      if (detail.revoked) {
        await markNeedsReconnect(account.id, input.actor.id, detail.error);
        return { ok: false, error: plannerCopy.reconnectNeeded };
      }
      continue;
    }
    const before = await prisma.plannerInboxItem.count({
      where: { userId: input.actor.id, source: GMAIL_SOURCE, externalId: detail.message.id },
    });
    await importMessage({
      userId: input.actor.id,
      accountId: account.id,
      accountEmail: account.email,
      message: { ...detail.message, threadId: detail.message.threadId || row.threadId },
    });
    const after = await prisma.plannerInboxItem.count({
      where: { userId: input.actor.id, source: GMAIL_SOURCE, externalId: detail.message.id },
    });
    if (after > before) imported += 1;
  }
  await prisma.plannerGmailAccount.updateMany({
    where: { id: account.id, userId: input.actor.id },
    data: { lastSyncedAt: new Date(), lastError: null, status: "CONNECTED" },
  });
  return { ok: true, imported };
}

export async function syncPlannerGmailAccounts(
  actor: PlannerActor,
): Promise<PlannerGmailResult<{ synced: number; imported: number }>> {
  const accounts = await prisma.plannerGmailAccount.findMany({
    where: { userId: actor.id, status: "CONNECTED" },
    select: { id: true },
  });
  let synced = 0;
  let imported = 0;
  for (const account of accounts) {
    const result = await syncPlannerGmailAccount({ actor, accountId: account.id });
    if (result.ok) {
      synced += 1;
      imported += result.imported;
    }
  }
  return { ok: true, synced, imported };
}

export type PlannerGmailEmail = {
  id: string;
  subject: string;
  sender: string | null;
  accountEmail: string | null;
  accountDomain: string | null;
  receivedAt: Date | null;
  externalUrl: string | null;
  bodyHtml: string;
};

function toGmailEmail(item: {
  id: string;
  title: string;
  sender: string | null;
  accountEmail: string | null;
  receivedAt: Date | null;
  externalUrl: string | null;
  bodyHtml: string;
}): PlannerGmailEmail {
  return {
    id: item.id,
    subject: item.title,
    sender: item.sender,
    accountEmail: item.accountEmail,
    accountDomain: item.accountEmail ? gmailAccountDomain(item.accountEmail) : null,
    receivedAt: item.receivedAt,
    externalUrl: item.externalUrl,
    bodyHtml: item.bodyHtml,
  };
}

async function fetchOwnedGmailBody(
  actor: PlannerActor,
  item: {
    id: string;
    gmailAccountId: string | null;
    externalId: string | null;
  },
): Promise<{ ok: true; bodyHtml: string } | { ok: false; status: 400 | 404; error: string }> {
  if (!item.gmailAccountId || !item.externalId) return { ok: true, bodyHtml: "" };
  const account = await prisma.plannerGmailAccount.findFirst({
    where: { id: item.gmailAccountId, userId: actor.id },
  });
  if (!account) return { ok: true, bodyHtml: "" };
  if (account.status === "NEEDS_RECONNECT") return { ok: false, status: 400, error: plannerCopy.reconnectNeeded };
  const token = await accessTokenForAccount(account);
  if (!token.ok) return { ok: false, status: 400, error: token.error };
  const detail = await getGmailProvider().getMessage({ accessToken: token.accessToken, messageId: item.externalId });
  if (!detail.ok) {
    if (detail.revoked) await markNeedsReconnect(account.id, actor.id, detail.error);
    return { ok: false, status: 400, error: detail.revoked ? plannerCopy.reconnectNeeded : plannerCopy.gmailReadFailed };
  }
  const bodyHtml = sanitizedMessageBody(detail.message);
  await prisma.plannerInboxItem.updateMany({
    where: { id: item.id, userId: actor.id, emailBody: null },
    data: { emailBody: bodyHtml },
  });
  return { ok: true, bodyHtml };
}

/**
 * Full plain-text body for a Gmail inbox row that is becoming a board card.
 * Fetches the message when no body is stored. Null means keep the snippet.
 */
export async function plannerGmailCardText(
  actor: PlannerActor,
  item: { id: string; gmailAccountId: string | null; externalId: string | null; emailBody: string | null },
): Promise<string | null> {
  let bodyHtml = item.emailBody;
  if (bodyHtml == null) {
    try {
      const fetched = await fetchOwnedGmailBody(actor, item);
      if (!fetched.ok) return null;
      bodyHtml = fetched.bodyHtml;
    } catch {
      return null;
    }
  }
  const text = gmailHtmlToPlainText(bodyHtml);
  if (text.length <= PLANNER_DESCRIPTION_MAX) return text || null;
  return `${text.slice(0, PLANNER_DESCRIPTION_MAX - 2).replace(/[\uD800-\uDBFF]$/, "")}\n…`;
}

/**
 * Reads one Gmail inbox card for its owner. Other users get 403. Missing cards get 404.
 * A card synced before bodies were stored is fetched once with format=full and cached.
 */
export async function readPlannerGmailEmail(input: {
  actor: PlannerActor;
  itemId: string;
}): Promise<{ ok: true; email: PlannerGmailEmail } | { ok: false; status: 400 | 403 | 404; error: string }> {
  const item = await prisma.plannerInboxItem.findUnique({ where: { id: input.itemId } });
  if (!item || item.source !== GMAIL_SOURCE) return { ok: false, status: 404, error: plannerCopy.inboxDenied };
  if (item.userId !== input.actor.id) return { ok: false, status: 403, error: plannerCopy.inboxDenied };
  let bodyHtml = item.emailBody;
  if (bodyHtml == null) {
    const fetched = await fetchOwnedGmailBody(input.actor, item);
    if (!fetched.ok) return fetched;
    bodyHtml = fetched.bodyHtml;
  } else {
    bodyHtml = sanitizeGmailBody({ html: bodyHtml });
  }
  return { ok: true, email: toGmailEmail({ ...item, bodyHtml }) };
}

/** Imports All Inbox mail for accounts that have never synced. Safe to await during page load. */
export async function syncUnsyncedPlannerGmail(actor: PlannerActor) {
  if (!gmailSignInConfigured()) return;
  try {
    const fresh = await prisma.plannerGmailAccount.findMany({
      where: { userId: actor.id, status: "CONNECTED", lastSyncedAt: null },
      select: { id: true },
    });
    for (const account of fresh) {
      await syncPlannerGmailAccount({ actor, accountId: account.id });
    }
  } catch {
    // A failed first sync must not block Planner.
  }
}

async function staleAccounts(userId: string) {
  const cutoff = new Date(Date.now() - GMAIL_STALE_MS);
  return prisma.plannerGmailAccount.findMany({
    where: {
      userId,
      status: "CONNECTED",
      OR: [{ lastSyncedAt: null }, { lastSyncedAt: { lt: cutoff } }],
    },
    select: { id: true },
  });
}

export async function refreshStalePlannerGmail(actor: PlannerActor) {
  if (!gmailSignInConfigured()) return;
  const stale = await staleAccounts(actor.id);
  if (stale.length === 0) return;
  for (const account of stale) {
    await syncPlannerGmailAccount({ actor, accountId: account.id });
  }
}

/** Starts a stale Gmail refresh without blocking Planner page render. */
export function schedulePlannerGmailRefresh(actor: PlannerActor) {
  if (!gmailSignInConfigured()) return;
  const existing = inflightSync.get(actor.id);
  if (existing) return;
  const run = refreshStalePlannerGmail(actor)
    .catch(() => undefined)
    .finally(() => {
      inflightSync.delete(actor.id);
    });
  inflightSync.set(actor.id, run);
}

export async function completePlannerGmailOAuth(input: {
  actor: PlannerActor;
  code: string;
  redirectUri: string;
}): Promise<PlannerGmailResult<{ email: string }>> {
  if (!gmailSignInConfigured()) return { ok: false, error: plannerCopy.gmailNotConfigured };
  const exchanged = await getGmailProvider().exchangeCode({
    code: input.code,
    redirectUri: input.redirectUri,
  });
  if (!exchanged.ok) return { ok: false, error: plannerCopy.gmailConnectError };
  const profile = await getGmailProvider().fetchAccountEmail(exchanged.tokens.accessToken);
  if (!profile.ok) return { ok: false, error: plannerCopy.gmailConnectError };
  const existing = await prisma.plannerGmailAccount.findUnique({
    where: { userId_email: { userId: input.actor.id, email: profile.email } },
  });
  const refreshToken =
    exchanged.tokens.refreshToken ||
    (existing ? openPlannerToken(existing.refreshTokenNonce, existing.refreshTokenCipher) : null);
  if (!refreshToken) return { ok: false, error: plannerCopy.gmailConnectError };
  const saved = await upsertPlannerGmailAccount({
    actor: input.actor,
    email: profile.email,
    accessToken: exchanged.tokens.accessToken,
    refreshToken,
    expiresAt: exchanged.tokens.expiresAt,
  });
  if (!saved.ok) return saved;
  return { ok: true, email: profile.email };
}
