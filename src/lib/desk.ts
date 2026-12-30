import { Prisma, type DeskTicketStatus as PrismaDeskTicketStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { deskHtmlToText, sanitizeDeskHtml } from "@/lib/desk-html";
import {
  DESK_TERMINAL_STATUSES,
  canTransitionDeskTicket,
  deskTicketKey,
  isDeskTicketStatus,
  isDeskTicketUrgency,
  parseDeskTicketKey,
  type DeskTicketStatus,
  type DeskTicketUrgency,
} from "@/lib/desk-workflow";
import {
  validateDeskAttachment,
  type DeskAttachmentCheck,
} from "@/lib/desk-attachments";
import { validateDeskCreate, validateDeskPatch, type DeskFieldInput } from "@/lib/desk-validation";
import { can } from "@/lib/permissions";
import { normalizeEmail } from "@/lib/users-validation";

const personSelect = { id: true, name: true, email: true, role: true } as const;

export type DeskActor = { id: string; role: string; deactivatedAt?: Date | null };

export function canUseDesk(user: DeskActor | null | undefined) {
  if (!user || user.deactivatedAt) return false;
  return can(user, "useDesk");
}

async function requireActiveAssignee(assigneeId: string | null) {
  if (!assigneeId) return { ok: true as const, assigneeId: null };
  const user = await prisma.user.findUnique({
    where: { id: assigneeId },
    select: { id: true, deactivatedAt: true },
  });
  if (!user || user.deactivatedAt) {
    return { ok: false as const, error: "Choose an active team member." };
  }
  return { ok: true as const, assigneeId: user.id };
}

export function serializeDeskTicketListItem(ticket: {
  id: string;
  ticketNumber: number;
  reporterEmail: string;
  summary: string;
  websiteUrl: string | null;
  dueDate: Date | null;
  urgency: DeskTicketUrgency | null;
  status: DeskTicketStatus;
  source: string;
  createdAt: Date;
  updatedAt: Date;
  assignee: { id: string; name: string; email: string } | null;
  createdBy: { id: string; name: string; email: string } | null;
  customer?: { id: string; name: string; email: string; company: string | null } | null;
  _count: { attachments: number };
}) {
  return {
    id: ticket.id,
    key: deskTicketKey(ticket.ticketNumber),
    ticketNumber: ticket.ticketNumber,
    reporterEmail: ticket.reporterEmail,
    customer: ticket.customer ?? null,
    summary: ticket.summary,
    websiteUrl: ticket.websiteUrl,
    dueDate: ticket.dueDate?.toISOString() ?? null,
    urgency: ticket.urgency,
    status: ticket.status,
    source: ticket.source,
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString(),
    assignee: ticket.assignee,
    createdBy: ticket.createdBy,
    attachmentCount: ticket._count.attachments,
  };
}

export async function listDeskAssignees() {
  return prisma.user.findMany({
    where: { deactivatedAt: null },
    orderBy: { name: "asc" },
    select: personSelect,
  });
}

export async function listDeskTickets(filters: {
  status?: string | null;
  urgency?: string | null;
  assigneeId?: string | null;
  search?: string | null;
}) {
  const where: Prisma.DeskTicketWhereInput = {};
  if (filters.status && isDeskTicketStatus(filters.status)) where.status = filters.status;
  if (filters.urgency && isDeskTicketUrgency(filters.urgency)) where.urgency = filters.urgency;
  if (filters.assigneeId === "unassigned") where.assigneeId = null;
  else if (filters.assigneeId) where.assigneeId = filters.assigneeId;

  const search = filters.search?.trim() ?? "";
  if (search) {
    const ticketNumber = parseDeskTicketKey(search);
    const deskPrefix = /^DESK-?(\d*)$/i.exec(search);
    if (ticketNumber) {
      where.ticketNumber = ticketNumber;
    } else if (deskPrefix) {
      if (deskPrefix[1]) where.ticketNumber = Number(deskPrefix[1]);
    } else {
      where.OR = [
        { summary: { contains: search, mode: "insensitive" } },
        { reporterEmail: { contains: search, mode: "insensitive" } },
        { detailsText: { contains: search, mode: "insensitive" } },
        { customer: { name: { contains: search, mode: "insensitive" } } },
        { customer: { email: { contains: search, mode: "insensitive" } } },
      ];
    }
  }

  const tickets = await prisma.deskTicket.findMany({
    where,
    orderBy: [{ createdAt: "desc" }, { ticketNumber: "desc" }],
    include: {
      assignee: { select: personSelect },
      createdBy: { select: personSelect },
      customer: { select: { id: true, name: true, email: true, company: true } },
      _count: { select: { attachments: true } },
    },
  });
  return tickets.map(serializeDeskTicketListItem);
}

const reporterCustomerSelect = { id: true, name: true, email: true, company: true, active: true } as const;

export async function listDeskReporterCustomers() {
  return prisma.deskCustomer.findMany({
    where: { active: true },
    orderBy: [{ name: "asc" }, { email: "asc" }],
    select: { id: true, name: true, email: true, company: true },
  });
}

/** Exact case-insensitive email match. LOWER() avoids ILIKE wildcards such as `_` and `%`. */
async function findActiveDeskCustomerByEmail(reporterEmail: string) {
  const email = normalizeEmail(reporterEmail);
  if (!email) return null;
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT id
    FROM "DeskCustomer"
    WHERE LOWER(email) = ${email}
      AND active = true
    LIMIT 1
  `);
  const id = rows[0]?.id;
  if (!id) return null;
  return prisma.deskCustomer.findFirst({
    where: { id, active: true },
    select: reporterCustomerSelect,
  });
}

export async function resolveDeskReporter(customerId: string | null, reporterEmail: string) {
  if (customerId) {
    const customer = await prisma.deskCustomer.findFirst({
      where: { id: customerId, active: true },
      select: reporterCustomerSelect,
    });
    if (!customer) return { ok: false as const, error: "Choose an active customer." };
    return { ok: true as const, customerId: customer.id, reporterEmail };
  }
  const matched = await findActiveDeskCustomerByEmail(reporterEmail);
  return { ok: true as const, customerId: matched?.id ?? null, reporterEmail };
}

export async function findDeskTicket(idOrKey: string) {
  const ticketNumber = parseDeskTicketKey(idOrKey);
  const ticket = await prisma.deskTicket.findFirst({
    where: ticketNumber ? { ticketNumber } : { id: idOrKey },
    include: {
      assignee: { select: personSelect },
      createdBy: { select: personSelect },
      customer: { select: { id: true, name: true, email: true, company: true } },
      attachments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true,
          uploadedBy: { select: personSelect },
        },
      },
      comments: {
        orderBy: { createdAt: "asc" },
        include: {
          staffUser: { select: { id: true, name: true, email: true } },
          customer: { select: { id: true, name: true, email: true } },
        },
      },
    },
  });
  return ticket;
}

export async function createDeskTicket(actor: DeskActor, input: DeskFieldInput) {
  let reporterEmail = input.reporterEmail;
  if ((reporterEmail == null || reporterEmail === "") && typeof input.customerId === "string" && input.customerId) {
    const selected = await prisma.deskCustomer.findFirst({
      where: { id: input.customerId, active: true },
      select: { email: true },
    });
    if (selected) reporterEmail = selected.email;
  }
  const parsed = validateDeskCreate({ ...input, reporterEmail });
  if (!parsed.ok) return parsed;
  const assignee = await requireActiveAssignee(parsed.fields.assigneeId);
  if (!assignee.ok) return assignee;
  const reporter = await resolveDeskReporter(parsed.fields.customerId, parsed.fields.reporterEmail);
  if (!reporter.ok) return reporter;
  const detailsHtml = parsed.fields.detailsHtml ? sanitizeDeskHtml(parsed.fields.detailsHtml) : null;
  const detailsText = detailsHtml ? deskHtmlToText(detailsHtml) : null;
  const ticket = await prisma.deskTicket.create({
    data: {
      reporterEmail: reporter.reporterEmail,
      customerId: reporter.customerId,
      summary: parsed.fields.summary,
      websiteUrl: parsed.fields.websiteUrl,
      detailsHtml,
      detailsText,
      dueDate: parsed.fields.dueDate,
      urgency: parsed.fields.urgency,
      assigneeId: assignee.assigneeId,
      createdById: actor.id,
      source: "INTERNAL",
      status: "OPEN",
    },
  });
  return { ok: true as const, ticket };
}

/**
 * SLA columns that move with a status change. A reopened ticket is no longer
 * resolved, so its resolution time is measured again from the next completion.
 */
function deskResolutionChange(
  from: DeskTicketStatus,
  to: DeskTicketStatus,
  now: Date,
): Prisma.DeskTicketUpdateInput {
  if (to === "COMPLETED") return { resolvedAt: now };
  if (from === "COMPLETED" && to !== "CANCELLED") {
    return { resolvedAt: null, reopenedCount: { increment: 1 }, reopenedAt: now };
  }
  return {};
}

export async function updateDeskTicket(
  idOrKey: string,
  input: DeskFieldInput & { status?: unknown },
  /** Limits the write to a ticket still assigned to this person. */
  guard?: { assigneeId: string },
) {
  const existing = await findDeskTicket(idOrKey);
  if (!existing || (guard && existing.assigneeId !== guard.assigneeId)) {
    return { ok: false as const, error: "Ticket not found.", status: 404 as const };
  }

  const parsed = validateDeskPatch(input);
  if (!parsed.ok) return { ok: false as const, error: parsed.error, status: 400 as const };

  const data: Prisma.DeskTicketUpdateInput = {};
  if (parsed.fields.reporterEmail !== undefined) data.reporterEmail = parsed.fields.reporterEmail;
  if (parsed.fields.summary !== undefined) data.summary = parsed.fields.summary;
  if (parsed.fields.websiteUrl !== undefined) data.websiteUrl = parsed.fields.websiteUrl;
  if (parsed.fields.dueDate !== undefined) data.dueDate = parsed.fields.dueDate;
  if (parsed.fields.urgency !== undefined) data.urgency = parsed.fields.urgency;
  if (parsed.fields.detailsHtml !== undefined) {
    const detailsHtml = parsed.fields.detailsHtml ? sanitizeDeskHtml(parsed.fields.detailsHtml) : null;
    data.detailsHtml = detailsHtml;
    data.detailsText = detailsHtml ? deskHtmlToText(detailsHtml) : null;
  }
  if (parsed.fields.assigneeId !== undefined) {
    const assignee = await requireActiveAssignee(parsed.fields.assigneeId);
    if (!assignee.ok) return { ok: false as const, error: assignee.error, status: 400 as const };
    data.assignee = assignee.assigneeId
      ? { connect: { id: assignee.assigneeId } }
      : { disconnect: true };
  }

  if ("status" in input && input.status != null && input.status !== "") {
    if (typeof input.status !== "string" || !isDeskTicketStatus(input.status)) {
      return { ok: false as const, error: "Choose a valid status.", status: 400 as const };
    }
    if (input.status !== existing.status) {
      if (!canTransitionDeskTicket(existing.status, input.status)) {
        return { ok: false as const, error: "That status change is not allowed.", status: 400 as const };
      }
      data.status = input.status as PrismaDeskTicketStatus;
      Object.assign(data, deskResolutionChange(existing.status, input.status, new Date()));
    }
  }

  try {
    const ticket = await prisma.deskTicket.update({
      // The transition was checked against `existing.status`, so only write if it still holds.
      // Otherwise Completed and Changes Required sent together would both succeed.
      where: { id: existing.id, ...(data.status ? { status: existing.status } : {}), ...guard },
      data,
    });
    return { ok: true as const, ticket };
  } catch (error) {
    if ((data.status || guard) && error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
      return {
        ok: false as const,
        error: "This ticket's status just changed. Refresh and try again.",
        status: 409 as const,
      };
    }
    throw error;
  }
}

export async function addDeskAttachments(
  actor: DeskActor,
  idOrKey: string,
  files: Array<{ fileName: string; mimeType: string; sizeBytes: number; content: Buffer }>,
) {
  const ticket = await findDeskTicket(idOrKey);
  if (!ticket) return { ok: false as const, error: "Ticket not found.", status: 404 as const };
  if (!files.length) return { ok: false as const, error: "Choose a file to upload.", status: 400 as const };

  const existingCount = ticket.attachments.length;
  const created = [];
  for (const [index, file] of files.entries()) {
    const checked: DeskAttachmentCheck = validateDeskAttachment({
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      existingCount,
      incomingCount: files.length,
    });
    if (!checked.ok) return { ok: false as const, error: checked.error, status: 400 as const };
    const row = await prisma.deskTicketAttachment.create({
      data: {
        ticketId: ticket.id,
        uploadedById: actor.id,
        fileName: checked.fileName,
        mimeType: checked.mimeType,
        sizeBytes: checked.sizeBytes,
        content: Uint8Array.from(file.content),
      },
      select: {
        id: true,
        fileName: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
    });
    created.push(row);
    void index;
  }
  return { ok: true as const, attachments: created };
}

export async function getDeskAttachment(idOrKey: string, attachmentId: string) {
  const ticket = await findDeskTicket(idOrKey);
  if (!ticket) return null;
  return prisma.deskTicketAttachment.findFirst({
    where: { id: attachmentId, ticketId: ticket.id },
  });
}

export async function deskTicketCounts() {
  const [total, open] = await Promise.all([
    prisma.deskTicket.count(),
    prisma.deskTicket.count({
      where: { status: { notIn: [...DESK_TERMINAL_STATUSES] } },
    }),
  ]);
  return { total, open };
}
