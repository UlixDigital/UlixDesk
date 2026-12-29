import { createClient } from "@/lib/clients";
import { prisma } from "@/lib/db";
import type { NormalizedOnboarding, OnboardingSummary } from "@/lib/onboarding-validation";
import { createProject } from "@/lib/projects";

export type OnboardingClientChoice = {
  id: string;
  name: string;
  currency: string;
  primaryEmail: string | null;
  activeProjectCount: number;
};

/** Active clients for the picker. No rates, budgets, or amounts are read. */
export async function listOnboardingClients(): Promise<OnboardingClientChoice[]> {
  const rows = await prisma.client.findMany({
    where: { archivedAt: null },
    select: {
      id: true,
      name: true,
      currency: true,
      emails: { orderBy: { position: "asc" }, take: 1, select: { email: true } },
      _count: { select: { projects: { where: { archivedAt: null } } } },
    },
  });
  return rows
    .map((row) => ({
      id: row.id,
      name: row.name,
      currency: row.currency,
      primaryEmail: row.emails[0]?.email ?? null,
      activeProjectCount: row._count.projects,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }) || a.id.localeCompare(b.id));
}

/** Currency used for a cost budget and a project bill rate on this submission. */
export async function onboardingCurrency(input: {
  mode: "new" | "existing";
  clientCurrency: string;
  existingClientId: string;
  fallback: string;
}): Promise<string> {
  if (input.mode === "new") return input.clientCurrency.trim() || input.fallback;
  const id = input.existingClientId.trim();
  if (!id) return input.fallback;
  const client = await prisma.client.findUnique({
    where: { id },
    select: { currency: true },
  });
  return client?.currency ?? input.fallback;
}

/** Writes the client (when new) and every project, budget, and rate, or nothing at all. */
export async function saveOnboarding(
  data: NormalizedOnboarding,
  actorId: string,
): Promise<{ ok: true; summary: OnboardingSummary } | { ok: false; clientError: string }> {
  return prisma.$transaction(async (tx) => {
    let client: OnboardingSummary["client"] & { currency: string };
    if (data.client.mode === "new") {
      const created = await createClient(data.client.data, tx);
      client = { id: created.id, name: created.name, isNew: true, currency: created.currency };
    } else {
      const existing = await tx.client.findUnique({
        where: { id: data.client.id },
        select: { id: true, name: true, archivedAt: true, currency: true },
      });
      if (!existing) return { ok: false, clientError: "That client no longer exists." };
      if (existing.archivedAt) {
        return { ok: false, clientError: "That client is archived. Choose an active client." };
      }
      client = { id: existing.id, name: existing.name, isNew: false, currency: existing.currency };
    }

    const projects: OnboardingSummary["projects"] = [];
    for (const project of data.projects) {
      const created = await createProject({ ...project, clientId: client.id }, tx);
      if (project.budget) {
        const startsOn = project.budget.startsOn
          ? new Date(`${project.budget.startsOn}T00:00:00.000Z`)
          : null;
        await tx.budget.create({
          data: {
            scope: "project",
            projectId: created.id,
            clientId: null,
            basis: project.budget.basis,
            amount: project.budget.amount,
            currency: project.budget.basis === "cost" ? client.currency : null,
            recurrence: project.budget.recurrence,
            startsOn,
            billableOnly: project.budget.billableOnly,
            alertPercent: project.budget.alertPercent,
            hardStop: project.budget.hardStop,
            createdById: actorId,
          },
        });
      }
      if (project.rate) {
        await tx.billRate.create({
          data: {
            scope: "project",
            clientId: client.id,
            projectId: created.id,
            userId: null,
            amountMinor: project.rate.amountMinor,
            currency: client.currency,
            effectiveFrom: project.rate.effectiveFrom,
            createdById: actorId,
          },
        });
      }
      projects.push({ id: created.id, name: created.name, billable: created.billable });
    }
    return { ok: true, summary: { client: { id: client.id, name: client.name, isNew: client.isNew }, projects } };
  });
}
