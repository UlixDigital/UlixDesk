import { revalidatePath } from "next/cache";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  forbidden: () => {
    const error = new Error("Forbidden");
    (error as Error & { digest: string }).digest = "NEXT_HTTP_ERROR_FALLBACK;403";
    throw error;
  },
}));

import { saveClientAction } from "@/app/clients/actions";
import { saveOnboardingAction } from "@/app/onboarding/actions";
import { setWorkspaceCurrency } from "@/lib/bill-rates";
import { archiveClient, createClient, listClients } from "@/lib/clients";
import { prisma } from "@/lib/db";
import { listOnboardingClients } from "@/lib/onboarding";
import { emptyOnboardingValues, type OnboardingState } from "@/lib/onboarding-validation";
import { createProject, listProjects } from "@/lib/projects";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { signInAs } from "@/lib/test-actor";
import { setTestRequestHeaders, setTestSessionToken } from "@/lib/test-hooks";
import { emptyClientFormValues } from "@/lib/validation";

const initialState: OnboardingState = {
  errors: {},
  values: emptyOnboardingValues("USD"),
  summary: null,
};

type ProjectInput = {
  name: string;
  description?: string;
  billable?: boolean;
  budgetAmount?: string;
  budgetBasis?: string;
  budgetRecurrence?: string;
  budgetStartsOn?: string;
  budgetAlertPercent?: string;
  budgetBillableOnly?: boolean;
  budgetHardStop?: boolean;
  rateAmount?: string;
  rateEffectiveFrom?: string;
};

function onboardingForm(input: {
  client?: Record<string, string | string[]>;
  existingClientId?: string;
  projects: ProjectInput[];
  extra?: Record<string, string>;
}) {
  const formData = new FormData();
  if (input.existingClientId !== undefined) {
    formData.set("mode", "existing");
    formData.set("existingClientId", input.existingClientId);
  } else {
    formData.set("mode", "new");
    formData.set("currency", "USD");
  }
  for (const [key, value] of Object.entries(input.client ?? {})) {
    if (Array.isArray(value)) {
      formData.delete(key);
      value.forEach((item) => formData.append(key, item));
    } else {
      formData.set(key, value);
    }
  }
  input.projects.forEach((project, index) => {
    const key = `p${index + 1}`;
    formData.append("projectKey", key);
    formData.set(`project-${key}-name`, project.name);
    formData.set(`project-${key}-description`, project.description ?? "");
    if (project.billable !== false) formData.set(`project-${key}-billable`, "on");
    formData.set(`project-${key}-budgetBasis`, project.budgetBasis ?? "hours");
    formData.set(`project-${key}-budgetAmount`, project.budgetAmount ?? "");
    formData.set(`project-${key}-budgetRecurrence`, project.budgetRecurrence ?? "total");
    formData.set(`project-${key}-budgetStartsOn`, project.budgetStartsOn ?? "");
    formData.set(`project-${key}-budgetAlertPercent`, project.budgetAlertPercent ?? "");
    if (project.budgetBillableOnly !== false) formData.set(`project-${key}-budgetBillableOnly`, "on");
    if (project.budgetHardStop) formData.set(`project-${key}-budgetHardStop`, "on");
    formData.set(`project-${key}-rateAmount`, project.rateAmount ?? "");
    formData.set(`project-${key}-rateEffectiveFrom`, project.rateEffectiveFrom ?? "2026-04-01");
  });
  for (const [key, value] of Object.entries(input.extra ?? {})) formData.set(key, value);
  return formData;
}

function submit(formData: FormData) {
  return saveOnboardingAction(initialState, formData);
}

async function makeClient(name: string, currency = "USD", emails: string[] = []) {
  return createClient({ name, address: null, phone: null, emails, currency });
}

async function counts() {
  const [clients, emails, projects, rates, budgets] = await Promise.all([
    prisma.client.count(),
    prisma.clientEmail.count(),
    prisma.project.count(),
    prisma.billRate.count(),
    prisma.budget.count(),
  ]);
  return { clients, emails, projects, rates, budgets };
}

const nothing = { clients: 0, emails: 0, projects: 0, rates: 0, budgets: 0 };

function isForbidden(error: unknown) {
  return (
    error instanceof Error &&
    "digest" in error &&
    String((error as Error & { digest?: string }).digest).includes("403")
  );
}

beforeEach(async () => {
  await resetTestDatabase();
  vi.mocked(revalidatePath).mockClear();
  await signInAs("owner", "onboarding-owner@ulix.test");
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("client onboarding", () => {
  it("creates a new client, its emails, and one linked project", async () => {
    const state = await submit(
      onboardingForm({
        client: {
          name: "Harbor Co",
          currency: "LKR",
          emails: ["accounts@harbor.test"],
          emailDraft: "owner@harbor.test",
          phone: "+94 11 234 5678",
          address: "1 Dock Street",
          billingAddress: "PO Box 7",
        },
        projects: [{ name: "Harbor Website", description: "Marketing site" }],
      }),
    );

    expect(state.errors).toEqual({});
    const [client] = await listClients("active", "");
    expect(client).toMatchObject({
      name: "Harbor Co",
      currency: "LKR",
      emails: ["accounts@harbor.test", "owner@harbor.test"],
      phone: "+94 11 234 5678",
      address: "1 Dock Street",
      billingAddress: "PO Box 7",
      archivedAt: null,
    });
    const [project] = await listProjects("active", "");
    expect(project).toMatchObject({
      name: "Harbor Website",
      description: "Marketing site",
      billable: true,
      clientId: client.id,
    });
    expect(state.summary).toEqual({
      client: { id: client.id, name: "Harbor Co", isNew: true },
      projects: [{ id: project.id, name: "Harbor Website", billable: true }],
    });
    for (const path of ["/clients", `/clients/${client.id}/edit`, "/projects", "/onboarding"]) {
      expect(revalidatePath).toHaveBeenCalledWith(path);
    }
  });

  it("creates a new client with several projects", async () => {
    const state = await submit(
      onboardingForm({
        client: { name: "Lotus Labs" },
        projects: [{ name: "Discovery" }, { name: "Build" }, { name: "Internal", billable: false }],
      }),
    );

    expect(state.summary?.projects.map((project) => project.name)).toEqual(["Discovery", "Build", "Internal"]);
    const client = await prisma.client.findFirstOrThrow({ include: { projects: true } });
    expect(client.projects).toHaveLength(3);
    expect(client.projects.find((project) => project.name === "Internal")?.billable).toBe(false);
    expect(await prisma.project.count({ where: { clientId: client.id } })).toBe(3);
  });

  it("registers a new project against an existing client without changing it", async () => {
    const existing = await makeClient("Northwind", "EUR", ["hello@northwind.test"]);

    const state = await submit(
      onboardingForm({
        existingClientId: existing.id,
        // The hidden new-client panel still posts. It must be ignored.
        client: { name: "Should not be saved", currency: "JPY" },
        projects: [{ name: "Northwind Refresh" }],
      }),
    );

    expect(state.summary?.client).toEqual({ id: existing.id, name: "Northwind", isNew: false });
    expect(await counts()).toEqual({ ...nothing, clients: 1, emails: 1, projects: 1 });
    expect(await prisma.client.findFirstOrThrow()).toMatchObject({ name: "Northwind", currency: "EUR" });
    expect((await prisma.project.findFirstOrThrow()).clientId).toBe(existing.id);
  });

  it("writes nothing when any field is invalid, and names each one", async () => {
    const state = await submit(
      onboardingForm({
        client: { name: "Orphan Risk", emails: ["ok@orphan.test"] },
        projects: [{ name: "Fine" }, { name: "   " }, { name: "Long", description: "x".repeat(2001) }],
      }),
    );

    expect(state.summary).toBeNull();
    expect(state.errors.projects).toEqual({
      p2: { name: "Name is required." },
      p3: { description: "Description must be 2000 characters or fewer." },
    });
    expect(state.values.client.name).toBe("Orphan Risk");
    expect(state.values.projects.map((project) => project.name)).toEqual(["Fine", "   ", "Long"]);
    expect(await counts()).toEqual(nothing);

    const badClient = await submit(
      onboardingForm({ client: { name: "", emailDraft: "nope" }, projects: [{ name: "Fine" }] }),
    );
    expect(badClient.errors.client?.name).toBe("Name is required.");
    expect(badClient.errors.client?.emails).toBeTruthy();
    expect(await counts()).toEqual(nothing);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rolls back the client and earlier projects when the database rejects a later one", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    // A NUL byte passes form validation and is refused by PostgreSQL, inside the transaction.
    const state = await submit(
      onboardingForm({
        client: { name: "Rollback Ltd", emails: ["a@rollback.test"] },
        projects: [{ name: "First" }, { name: "Broken \u0000 name" }],
      }),
    );
    log.mockRestore();

    expect(state.summary).toBeNull();
    expect(state.errors.form).toBe("Something went wrong, so nothing was saved. Try again.");
    expect(await counts()).toEqual(nothing);
  });

  it("refuses an archived or missing client", async () => {
    const archived = await makeClient("Old Friend");
    await archiveClient(archived.id);

    const stale = await submit(onboardingForm({ existingClientId: archived.id, projects: [{ name: "Late" }] }));
    expect(stale.errors.existingClientId).toBe("That client is archived. Choose an active client.");

    const gone = await submit(onboardingForm({ existingClientId: "missing", projects: [{ name: "Late" }] }));
    expect(gone.errors.existingClientId).toBe("That client no longer exists.");
    expect(await prisma.project.count()).toBe(0);
  });

  it("lists active clients with their primary email and active project count", async () => {
    const zed = await makeClient("Zed", "GBP", ["first@zed.test", "second@zed.test"]);
    const amy = await makeClient("amy", "USD");
    const hidden = await makeClient("Hidden");
    await archiveClient(hidden.id);
    await createProject({ name: "Live", description: null, billable: true, clientId: zed.id });
    const done = await createProject({ name: "Done", description: null, billable: true, clientId: zed.id });
    await prisma.project.update({ where: { id: done.id }, data: { archivedAt: new Date() } });

    expect(await listOnboardingClients()).toEqual([
      { id: amy.id, name: "amy", currency: "USD", primaryEmail: null, activeProjectCount: 0 },
      { id: zed.id, name: "Zed", currency: "GBP", primaryEmail: "first@zed.test", activeProjectCount: 1 },
    ]);
  });

  it("keeps the workspace currency when the browser sends it as the default", async () => {
    await setWorkspaceCurrency("LKR");
    const state = await submit(
      onboardingForm({ client: { name: "Local Co", currency: "LKR" }, projects: [{ name: "Site" }] }),
    );
    expect(state.summary).not.toBeNull();
    expect((await prisma.client.findFirstOrThrow()).currency).toBe("LKR");
  });

  it("saves a project budget and bill rate override in the client's currency", async () => {
    const state = await submit(
      onboardingForm({
        client: { name: "Rate Co", currency: "LKR" },
        projects: [
          {
            name: "Retainer",
            budgetBasis: "cost",
            budgetAmount: "25000.50",
            budgetRecurrence: "monthly",
            budgetStartsOn: "2026-04-01",
            budgetAlertPercent: "75",
            budgetHardStop: true,
            rateAmount: "80.25",
            rateEffectiveFrom: "2026-04-02",
          },
        ],
      }),
    );

    expect(state.errors).toEqual({});
    const project = await prisma.project.findFirstOrThrow({
      include: { budget: true, billRates: true, client: true },
    });
    expect(project.client?.currency).toBe("LKR");
    expect(project.budget).toMatchObject({
      scope: "project",
      basis: "cost",
      amount: 2500050,
      currency: "LKR",
      recurrence: "monthly",
      alertPercent: 75,
      hardStop: true,
      billableOnly: true,
    });
    expect(project.billRates).toHaveLength(1);
    expect(project.billRates[0]).toMatchObject({
      scope: "project",
      amountMinor: 8025,
      currency: "LKR",
    });
    expect(project.billRates[0].effectiveFrom.toISOString().slice(0, 10)).toBe("2026-04-02");
  });

  it("uses an existing client's currency for a JPY cost budget and rate", async () => {
    const existing = await makeClient("Yen Co", "JPY");
    const state = await submit(
      onboardingForm({
        existingClientId: existing.id,
        client: { name: "Ignored", currency: "USD" },
        projects: [
          {
            name: "Tokyo site",
            budgetBasis: "cost",
            budgetAmount: "1500",
            rateAmount: "8000",
            rateEffectiveFrom: "2026-04-01",
          },
        ],
      }),
    );
    expect(state.summary).not.toBeNull();
    const project = await prisma.project.findFirstOrThrow({ include: { budget: true, billRates: true } });
    expect(project.budget).toMatchObject({ basis: "cost", amount: 1500, currency: "JPY" });
    expect(project.billRates[0]).toMatchObject({ amountMinor: 8000, currency: "JPY" });
  });

  it("writes nothing when a later project's rate is invalid for the currency", async () => {
    const state = await submit(
      onboardingForm({
        client: { name: "Precision Ltd", currency: "JPY" },
        projects: [
          { name: "Fine", budgetAmount: "10", rateAmount: "1000" },
          { name: "Too precise", rateAmount: "10.5" },
        ],
      }),
    );
    expect(state.summary).toBeNull();
    expect(state.errors.projects?.p2.rateAmount).toBeTruthy();
    expect(await counts()).toEqual(nothing);
  });
});

describe("client onboarding permissions", () => {
  const injected = {
    rate: "500",
    amount: "500",
    effectiveFrom: "2026-01-01",
    basis: "cost",
    recurrence: "total",
    "project-p1-rate": "500",
  };

  it.each(["owner", "admin", "manager"] as const)(
    "lets a %s onboard with a budget and bill rate, and ignores unscoped money fields",
    async (role) => {
      await signInAs(role, `onboarding-${role}-actor@ulix.test`);

      const created = await submit(
        onboardingForm({
          client: { name: `${role} client` },
          projects: [{ name: "Kickoff", budgetAmount: "8", rateAmount: "40.00", rateEffectiveFrom: "2026-04-01" }],
          extra: injected,
        }),
      );
      expect(created.summary).not.toBeNull();

      const added = await submit(
        onboardingForm({
          existingClientId: created.summary!.client.id,
          projects: [{ name: "Phase two" }],
          extra: injected,
        }),
      );
      expect(added.summary).not.toBeNull();
      expect(await counts()).toEqual({ ...nothing, clients: 1, projects: 2, rates: 1, budgets: 1 });
      expect(JSON.stringify([created.summary, added.summary])).not.toMatch(/amount|currency|rate|price|budget/i);
    },
  );

  it("answers a member with 403 and writes nothing", async () => {
    const existing = await makeClient("Target");
    await signInAs("member", "onboarding-member@ulix.test");

    await expect(
      submit(onboardingForm({ client: { name: "Sneaky" }, projects: [{ name: "Work" }] })),
    ).rejects.toSatisfy(isForbidden);
    await expect(
      submit(onboardingForm({ existingClientId: existing.id, projects: [{ name: "Work" }] })),
    ).rejects.toSatisfy(isForbidden);
    expect(await counts()).toEqual({ ...nothing, clients: 1 });
  });

  it("sends a signed-out visitor to sign in", async () => {
    setTestSessionToken(null);
    await expect(
      submit(onboardingForm({ client: { name: "Nobody" }, projects: [{ name: "Work" }] })),
    ).rejects.toThrow("REDIRECT:/login");
    expect(await counts()).toEqual(nothing);
  });

  it("refuses a cross-origin post", async () => {
    setTestRequestHeaders({ origin: "https://evil.example", host: "127.0.0.1:3000" });
    const state = await submit(onboardingForm({ client: { name: "Forged" }, projects: [{ name: "Work" }] }));
    setTestRequestHeaders(null);
    expect(state.errors.form).toBeTruthy();
    expect(await counts()).toEqual(nothing);
  });

  it("does not give managers the Clients create form", async () => {
    await signInAs("manager", "onboarding-manager-clients@ulix.test");
    const formData = new FormData();
    formData.set("name", "Through Clients");
    formData.set("currency", "USD");
    await expect(
      saveClientAction({ errors: {}, values: emptyClientFormValues }, formData),
    ).rejects.toSatisfy(isForbidden);
    expect(await counts()).toEqual(nothing);
  });
});
