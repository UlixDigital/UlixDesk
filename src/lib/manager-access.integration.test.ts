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

import { GET as dashboardRoute } from "@/app/api/dashboard/route";
import { GET as projectsRoute } from "@/app/api/projects/route";
import { GET as timerRoute } from "@/app/api/timer/route";
import { GET as invoicePdf } from "@/app/invoices/[id]/pdf/route";
import { archiveProjectAction, saveProjectAction } from "@/app/projects/actions";
import { GET as quotationPdf } from "@/app/quotations/[id]/pdf/route";
import { GET as quotationExport } from "@/app/quotations/export/route";
import { saveWorkspaceCurrencyAction } from "@/app/rates/actions";
import { GET as reportExport } from "@/app/reports/[report]/export/route";
import { GET as clientInvoiceExport } from "@/app/reports/client-invoices/export/route";
import { GET as agingExport } from "@/app/reports/invoice-aging/export/route";
import { prisma } from "@/lib/db";
import { prepareReport } from "@/lib/report-request";
import { todayInTimeZone, zonedDayStart } from "@/lib/time-zone";
import { resetTestDatabase } from "@/lib/reset-test-db";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { signInAs } from "@/lib/test-actor";
import { emptyProjectFormValues, type ProjectFormState } from "@/lib/project-validation";

const MONEY_TOKENS = new Set([
  "rate",
  "rates",
  "amount",
  "amounts",
  "total",
  "totals",
  "currency",
  "price",
  "prices",
  "earning",
  "earnings",
  "subtotal",
  "tax",
  "paid",
  "money",
]);

function isMoneyKey(key: string) {
  const tokens = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z]+/)
    .map((part) => part.toLowerCase());
  return tokens.some((token) => MONEY_TOKENS.has(token));
}

function moneyKeys(value: unknown, found: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) moneyKeys(item, found);
    return found;
  }
  if (!value || typeof value !== "object") return found;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (isMoneyKey(key)) found.push(key);
    moneyKeys(child, found);
  }
  return found;
}

function sessionRequest(url: string, cookie: string) {
  return new Request(url, { headers: { cookie: `${SESSION_COOKIE}=${cookie}` } });
}

function isForbidden(error: unknown) {
  return (
    error instanceof Error &&
    "digest" in error &&
    String((error as Error & { digest?: string }).digest).includes("403")
  );
}

beforeEach(async () => {
  await resetTestDatabase();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("manager access", () => {
  it("strips money from shared payloads and rejects financial routes", async () => {
    const { user: manager, cookie } = await signInAs("manager", "manager-api@ulix.test");
    const member = await prisma.user.create({
      data: { email: "member-api@ulix.test", name: "Harbor Member", role: "member", passwordHash: "unused" },
    });
    const client = await prisma.client.create({
      data: { name: "Harbor Co", currency: "JPY", address: "1 Dock Street", phone: "555-0100" },
    });
    const project = await prisma.project.create({
      data: { name: "Harbor Site", clientId: client.id, billable: true },
    });
    await prisma.billRate.create({
      data: {
        scope: "client",
        clientId: client.id,
        amountMinor: 424242,
        currency: "JPY",
        effectiveFrom: new Date("2020-01-01T00:00:00.000Z"),
        createdById: manager.id,
      },
    });
    const startedAt = new Date(zonedDayStart(todayInTimeZone("Asia/Colombo"), "Asia/Colombo").getTime() + 60 * 60 * 1000);
    const endedAt = new Date(startedAt.getTime() + 30 * 60 * 1000);
    await prisma.timeEntry.create({
      data: {
        projectId: project.id,
        userId: member.id,
        startedAt,
        endedAt,
        billable: true,
        note: "Drafting",
        source: "manual",
      },
    });

    const projects = await projectsRoute(sessionRequest("http://localhost/api/projects", cookie));
    expect(projects.status).toBe(200);
    const projectsBody = await projects.json();
    expect(moneyKeys(projectsBody)).toEqual([]);
    expect(JSON.stringify(projectsBody)).not.toMatch(/JPY|424242|amountMinor|currency/);
    expect(projectsBody.projects[0].client).toEqual({ id: client.id, name: "Harbor Co" });

    const dashboard = await dashboardRoute(sessionRequest("http://localhost/api/dashboard", cookie));
    expect(dashboard.status).toBe(200);
    const dashboardBody = await dashboard.json();
    expect(moneyKeys(dashboardBody)).toEqual([]);
    expect(JSON.stringify(dashboardBody)).not.toMatch(/JPY|USD|424242|amountMinor|\$/);

    const timer = await timerRoute(sessionRequest("http://localhost/api/timer", cookie));
    expect(timer.status).toBe(200);
    expect(moneyKeys(await timer.json())).toEqual([]);

    const prepared = await prepareReport({
      actor: manager,
      kind: "daily",
      params: {},
    });
    expect(prepared.showMoney).toBe(false);
    expect(prepared.manager).toBe(true);
    expect(prepared.report?.columns.map((column) => column.id).join(",")).not.toMatch(/amount|currency|rate|price/i);

    const csvResponse = await reportExport(new Request("http://localhost/reports/daily/export"), {
      params: Promise.resolve({ report: "daily" }),
    });
    expect(csvResponse.status).toBe(200);
    const csv = await csvResponse.text();
    expect(csv).toContain("0.5000");
    expect(csv).not.toMatch(/\b(JPY|USD|EUR|GBP)\b/);
    expect(csv).not.toMatch(/amount|currency|price|earning|\brate\b/i);
    expect(csv).not.toContain("424242");
    expect(csv).not.toContain("Harbor Co");

    const pdfResponse = await reportExport(new Request("http://localhost/reports/daily/export?format=pdf"), {
      params: Promise.resolve({ report: "daily" }),
    });
    expect(pdfResponse.status).toBe(200);
    const pdf = Buffer.from(await pdfResponse.arrayBuffer()).toString("latin1");
    expect(pdf).not.toMatch(/JPY|424242/);
    expect(pdf).not.toMatch(/Amount|Currency/);

    const invoice = await invoicePdf(new Request("http://localhost/invoices/missing/pdf"), {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(invoice.status).toBe(403);

    const quotePdf = await quotationPdf(new Request("http://localhost/quotations/missing/pdf"), {
      params: Promise.resolve({ id: "missing" }),
    });
    expect(quotePdf.status).toBe(403);

    expect((await quotationExport(new Request("http://localhost/quotations/export"))).status).toBe(403);
    expect((await clientInvoiceExport(new Request("http://localhost/reports/client-invoices/export"))).status).toBe(
      403,
    );
    expect((await agingExport(new Request("http://localhost/reports/invoice-aging/export"))).status).toBe(403);

    const currency = saveWorkspaceCurrencyAction(
      { error: null, code: null, notice: null, currency: "USD" },
      form({ currency: "EUR" }),
    );
    await expect(currency).rejects.toSatisfy(isForbidden);
    const settings = await prisma.workspaceSettings.findUnique({ where: { id: "workspace" } });
    expect(settings?.defaultCurrency ?? "USD").not.toBe("EUR");

    const archive = archiveProjectAction(form({ id: project.id }));
    await expect(archive).rejects.toSatisfy(isForbidden);
    expect((await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).archivedAt).toBeNull();

    const initial: ProjectFormState = { errors: {}, values: emptyProjectFormValues };
    await expect(
      saveProjectAction(initial, form({ name: "Manager Project", billable: "on", clientId: client.id })),
    ).rejects.toThrow("REDIRECT:/projects");
    const created = await prisma.project.findFirstOrThrow({ where: { name: "Manager Project" } });
    expect(created.clientId).toBe(client.id);
    expect(JSON.stringify(created)).not.toMatch(/amount|currency|rate|price/i);
  });
});

function form(entries: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(entries)) formData.set(key, value);
  return formData;
}
