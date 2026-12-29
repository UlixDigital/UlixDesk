import { prisma } from "@/lib/db";
import { sendPortalInviteEmail } from "@/lib/email-notifications";
import { hashPassword, verifyPassword, dummyPasswordHash } from "@/lib/password";
import { PORTAL_PASSWORD_MIN } from "@/lib/portal-copy";
import {
  createPortalSession,
  createPortalToken,
  hashPortalToken,
} from "@/lib/portal-session";
import { normalizeEmail, validateEmail, validatePersonName } from "@/lib/users-validation";

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const COMPANY_MAX = 160;

export function normalizeCompany(value: unknown) {
  if (value == null) return null;
  if (typeof value !== "string") return null;
  const company = value.replace(/\s+/g, " ").trim();
  if (!company) return null;
  return company.slice(0, COMPANY_MAX);
}

export function portalInviteUrl(origin: string, rawToken: string) {
  const base = origin.replace(/\/$/, "");
  return `${base}/portal/invite/${rawToken}`;
}

/** The invite link is emailed, so a configured origin wins over the request's Host. */
export function requestOrigin(request: Request) {
  const configured =
    (process.env.PORTAL_PUBLIC_URL ?? "").trim() || (process.env.ULIXDESK_PUBLIC_ORIGIN ?? "").trim();
  if (configured) return configured.replace(/\/$/, "");
  const url = new URL(request.url);
  const host = request.headers.get("host")?.trim() || url.host;
  return `${url.protocol}//${host}`;
}

export async function createDeskCustomerInvite(
  actorId: string,
  input: { name?: unknown; email?: unknown; company?: unknown },
  origin: string,
  now = new Date(),
) {
  const name = validatePersonName(typeof input.name === "string" ? input.name : "");
  if (!name.ok) return { ok: false as const, error: name.error };
  const email = validateEmail(typeof input.email === "string" ? input.email : "");
  if (!email.ok) return { ok: false as const, error: email.error };
  const company = normalizeCompany(input.company);

  const existing = await prisma.deskCustomer.findUnique({ where: { email: email.email } });
  if (existing?.active) {
    return { ok: false as const, error: "That customer already has an active portal account." };
  }

  await prisma.deskCustomerInvite.updateMany({
    where: { email: email.email, acceptedAt: null, revokedAt: null },
    data: { revokedAt: now },
  });

  const rawToken = createPortalToken();
  const invite = await prisma.deskCustomerInvite.create({
    data: {
      email: email.email,
      name: name.name,
      company,
      tokenHash: hashPortalToken(rawToken),
      expiresAt: new Date(now.getTime() + INVITE_TTL_MS),
      invitedById: actorId,
      createdAt: now,
    },
  });

  const inviteUrl = portalInviteUrl(origin, rawToken);
  const emailStatus = await sendPortalInviteEmail({
    email: invite.email,
    name: invite.name,
    url: inviteUrl,
    expiresAt: invite.expiresAt,
  });

  return {
    ok: true as const,
    invite: serializeInvite(invite),
    inviteUrl,
    rawToken,
    emailStatus,
  };
}

export function serializeInvite(invite: {
  id: string;
  email: string;
  name: string;
  company: string | null;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  invitedBy?: { id: string; name: string; email: string } | null;
}) {
  return {
    id: invite.id,
    email: invite.email,
    name: invite.name,
    company: invite.company,
    expiresAt: invite.expiresAt.toISOString(),
    acceptedAt: invite.acceptedAt?.toISOString() ?? null,
    revokedAt: invite.revokedAt?.toISOString() ?? null,
    createdAt: invite.createdAt.toISOString(),
    invitedBy: invite.invitedBy ?? null,
  };
}

export async function listPendingDeskInvites(now = new Date()) {
  const invites = await prisma.deskCustomerInvite.findMany({
    where: {
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: "desc" },
    include: { invitedBy: { select: { id: true, name: true, email: true } } },
  });
  return invites.map(serializeInvite);
}

export async function revokeDeskCustomerInvite(id: string, now = new Date()) {
  const invite = await prisma.deskCustomerInvite.findUnique({ where: { id } });
  if (!invite) return { ok: false as const, error: "Invite not found.", status: 404 as const };
  if (invite.acceptedAt) return { ok: false as const, error: "That invite was already used.", status: 400 as const };
  if (invite.revokedAt) return { ok: true as const, invite: serializeInvite(invite) };
  const updated = await prisma.deskCustomerInvite.update({
    where: { id },
    data: { revokedAt: now },
    include: { invitedBy: { select: { id: true, name: true, email: true } } },
  });
  return { ok: true as const, invite: serializeInvite(updated) };
}

export async function listDeskCustomers() {
  const customers = await prisma.deskCustomer.findMany({
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
    include: { _count: { select: { tickets: true } } },
  });
  return customers.map((customer) => ({
    id: customer.id,
    email: customer.email,
    name: customer.name,
    company: customer.company,
    active: customer.active,
    ticketCount: customer._count.tickets,
    createdAt: customer.createdAt.toISOString(),
  }));
}

export async function setDeskCustomerActive(id: string, active: boolean) {
  const customer = await prisma.deskCustomer.findUnique({ where: { id } });
  if (!customer) return { ok: false as const, error: "Customer not found.", status: 404 as const };
  const updated = await prisma.deskCustomer.update({
    where: { id },
    data: { active },
  });
  if (!active) {
    await prisma.deskCustomerSession.deleteMany({ where: { customerId: id } });
  }
  return {
    ok: true as const,
    customer: {
      id: updated.id,
      email: updated.email,
      name: updated.name,
      company: updated.company,
      active: updated.active,
      createdAt: updated.createdAt.toISOString(),
    },
  };
}

export async function findUsableInvite(rawToken: string, now = new Date()) {
  if (!rawToken || rawToken.length > 200) return null;
  const invite = await prisma.deskCustomerInvite.findUnique({
    where: { tokenHash: hashPortalToken(rawToken) },
  });
  if (!invite) return null;
  if (invite.acceptedAt || invite.revokedAt || invite.expiresAt <= now) return null;
  return invite;
}

export function validatePortalPassword(password: string, confirm: string) {
  if (!password) return "Enter a password.";
  if (password.length < PORTAL_PASSWORD_MIN) return "Password must be at least 8 characters.";
  if (password !== confirm) return "Those passwords don't match.";
  return null;
}

export async function acceptDeskCustomerInvite(
  rawToken: string,
  password: string,
  confirm: string,
  now = new Date(),
) {
  const passwordError = validatePortalPassword(password, confirm);
  if (passwordError) return { ok: false as const, error: passwordError, status: 400 as const };

  const invite = await findUsableInvite(rawToken, now);
  if (!invite) {
    return { ok: false as const, error: "This invite link is invalid or no longer available.", status: 400 as const };
  }

  const passwordHash = await hashPassword(password);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.deskCustomerInvite.findUnique({ where: { id: invite.id } });
      if (!current || current.acceptedAt || current.revokedAt || current.expiresAt <= now) {
        return { ok: false as const, error: "This invite link is invalid or no longer available.", status: 400 as const };
      }
      const existing = await tx.deskCustomer.findUnique({ where: { email: current.email } });
      if (existing?.active) {
        return { ok: false as const, error: "This invite link is invalid or no longer available.", status: 400 as const };
      }
      if (existing && !existing.active) {
        return { ok: false as const, error: "This invite link is invalid or no longer available.", status: 400 as const };
      }

      const customer = await tx.deskCustomer.create({
        data: {
          email: current.email,
          name: current.name,
          company: current.company,
          passwordHash,
          active: true,
          invitedById: current.invitedById,
        },
      });
      await tx.deskCustomerInvite.update({
        where: { id: current.id },
        data: { acceptedAt: now },
      });
      return { ok: true as const, customer };
    });
    if (!result.ok) return result;
    const session = await createPortalSession(result.customer.id, now);
    return {
      ok: true as const,
      customer: {
        id: result.customer.id,
        email: result.customer.email,
        name: result.customer.name,
        company: result.customer.company,
      },
      session,
    };
  } catch {
    return { ok: false as const, error: "This invite link is invalid or no longer available.", status: 400 as const };
  }
}

export async function authenticatePortalLogin(emailRaw: string, password: string) {
  const email = normalizeEmail(emailRaw);
  const customer = email
    ? await prisma.deskCustomer.findUnique({ where: { email } })
    : null;
  const hash = customer?.passwordHash ?? (await dummyPasswordHash());
  const matches = await verifyPassword(password, hash);
  if (!customer || !customer.active || !matches) {
    return { ok: false as const, error: "That email or password is incorrect." };
  }
  const session = await createPortalSession(customer.id);
  return {
    ok: true as const,
    customer: {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      company: customer.company,
    },
    session,
  };
}
