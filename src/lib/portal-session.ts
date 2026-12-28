import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { readCookieHeader } from "@/lib/session-cookie";
import { testState } from "@/lib/test-hooks";

export const PORTAL_SESSION_COOKIE = "ulixdesk_portal_session";
export const PORTAL_SESSION_MS = 14 * 24 * 60 * 60 * 1000;

export type PortalCustomer = {
  id: string;
  email: string;
  name: string;
  company: string | null;
};

const customerSelect = {
  id: true,
  email: true,
  name: true,
  company: true,
  active: true,
} as const;

export function hashPortalToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createPortalToken() {
  return randomBytes(32).toString("base64url");
}

export function portalSessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}

export function clearedPortalSessionCookie() {
  return {
    httpOnly: true as const,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
  };
}

function toPortalCustomer(row: {
  id: string;
  email: string;
  name: string;
  company: string | null;
}): PortalCustomer {
  return { id: row.id, email: row.email, name: row.name, company: row.company };
}

async function readPortalCookie() {
  if (process.env.VITEST === "true") return testState.portalSessionToken;
  const jar = await cookies();
  return jar.get(PORTAL_SESSION_COOKIE)?.value ?? null;
}

export async function writePortalSessionCookie(token: string, expiresAt: Date) {
  if (process.env.VITEST === "true") {
    testState.portalSessionToken = token;
    return;
  }
  const jar = await cookies();
  jar.set(PORTAL_SESSION_COOKIE, token, portalSessionCookieOptions(expiresAt));
}

export async function clearPortalSessionCookie() {
  if (process.env.VITEST === "true") {
    testState.portalSessionToken = null;
    return;
  }
  const jar = await cookies();
  jar.set(PORTAL_SESSION_COOKIE, "", clearedPortalSessionCookie());
}

export async function createPortalSession(customerId: string, now = new Date()) {
  const token = createPortalToken();
  const expiresAt = new Date(now.getTime() + PORTAL_SESSION_MS);
  await prisma.deskCustomerSession.create({
    data: {
      customerId,
      tokenHash: hashPortalToken(token),
      expiresAt,
      createdAt: now,
    },
  });
  return { token, expiresAt };
}

export async function destroyPortalSessionToken(token: string | null) {
  if (!token) return;
  await prisma.deskCustomerSession.deleteMany({
    where: { tokenHash: hashPortalToken(token) },
  });
}

export async function customerFromPresentedToken(token: string | null, now = new Date()) {
  if (!token) return null;
  const session = await prisma.deskCustomerSession.findUnique({
    where: { tokenHash: hashPortalToken(token) },
    include: { customer: { select: customerSelect } },
  });
  if (!session) return null;
  if (session.expiresAt <= now || !session.customer.active) {
    await prisma.deskCustomerSession.deleteMany({ where: { id: session.id } });
    return null;
  }
  return toPortalCustomer(session.customer);
}

export async function customerFromCookieHeader(cookieHeader: string | null, now = new Date()) {
  return customerFromPresentedToken(readCookieHeader(cookieHeader, PORTAL_SESSION_COOKIE), now);
}

export async function getCurrentPortalCustomer(now = new Date()) {
  return customerFromPresentedToken(await readPortalCookie(), now);
}

export async function requirePortalCustomer() {
  const customer = await getCurrentPortalCustomer();
  if (!customer) return null;
  return customer;
}
