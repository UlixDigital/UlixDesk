import { DEFAULT_CURRENCY } from "@/lib/currencies";
import { prisma } from "@/lib/db";
import { emailCopy, isEmailFlow, type EmailFlow } from "@/lib/email-copy";
import { can } from "@/lib/permissions";
import { DEFAULT_TIME_ZONE } from "@/lib/workspace-time";

const WORKSPACE_ID = "workspace";

const COLUMNS = {
  invoices: "emailInvoicesEnabled",
  portalInvites: "emailPortalInvitesEnabled",
  ticketUpdates: "emailTicketUpdatesEnabled",
  teamInvites: "emailTeamInvitesEnabled",
} as const satisfies Record<EmailFlow, string>;

export type EmailFlowSettings = Record<EmailFlow, boolean>;

/** A workspace with no settings row yet has every flow on, matching the column defaults. */
export async function getEmailFlowSettings(): Promise<EmailFlowSettings> {
  const row = await prisma.workspaceSettings.findUnique({ where: { id: WORKSPACE_ID } });
  return {
    invoices: row?.emailInvoicesEnabled ?? true,
    portalInvites: row?.emailPortalInvitesEnabled ?? true,
    ticketUpdates: row?.emailTicketUpdatesEnabled ?? true,
    teamInvites: row?.emailTeamInvitesEnabled ?? true,
  };
}

export async function emailFlowEnabled(flow: EmailFlow) {
  return (await getEmailFlowSettings())[flow];
}

export async function setEmailFlowEnabled(actor: { role: string }, flow: string, enabled: boolean) {
  if (!can(actor, "manageSettings")) return { ok: false as const, error: emailCopy.denied };
  if (!isEmailFlow(flow)) return { ok: false as const, error: emailCopy.invalidFlow };
  const data = { [COLUMNS[flow]]: enabled };
  await prisma.workspaceSettings.upsert({
    where: { id: WORKSPACE_ID },
    update: data,
    create: { id: WORKSPACE_ID, defaultCurrency: DEFAULT_CURRENCY, timeZone: DEFAULT_TIME_ZONE, ...data },
  });
  return { ok: true as const };
}
