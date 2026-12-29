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

/** Writes the client (when new) and every project, or nothing at all. */
export async function saveOnboarding(
  data: NormalizedOnboarding,
): Promise<{ ok: true; summary: OnboardingSummary } | { ok: false; clientError: string }> {
  return prisma.$transaction(async (tx) => {
    let client: OnboardingSummary["client"];
    if (data.client.mode === "new") {
      const created = await createClient(data.client.data, tx);
      client = { id: created.id, name: created.name, isNew: true };
    } else {
      const existing = await tx.client.findUnique({
        where: { id: data.client.id },
        select: { id: true, name: true, archivedAt: true },
      });
      if (!existing) return { ok: false, clientError: "That client no longer exists." };
      if (existing.archivedAt) {
        return { ok: false, clientError: "That client is archived. Choose an active client." };
      }
      client = { id: existing.id, name: existing.name, isNew: false };
    }

    const projects: OnboardingSummary["projects"] = [];
    for (const project of data.projects) {
      const created = await createProject({ ...project, clientId: client.id }, tx);
      projects.push({ id: created.id, name: created.name, billable: created.billable });
    }
    return { ok: true, summary: { client, projects } };
  });
}
