import { describe, expect, it } from "vitest";
import { budgetCopy } from "@/lib/budget-copy";
import {
  emptyOnboardingProject,
  emptyOnboardingValues,
  ONBOARDING_PROJECT_MAX,
  parseOnboardingFormData,
  validateOnboardingInput,
} from "@/lib/onboarding-validation";
import { rateCopy } from "@/lib/rate-copy";

function values() {
  const base = emptyOnboardingValues("LKR", "2026-04-01");
  base.client.name = "Acme";
  base.projects[0].name = "Website";
  return base;
}

describe("onboarding defaults", () => {
  it("starts on a new client in the workspace currency with one billable project", () => {
    const empty = emptyOnboardingValues("LKR", "2026-04-01");
    expect(empty.mode).toBe("new");
    expect(empty.client.currency).toBe("LKR");
    expect(empty.projects).toEqual([
      {
        key: "p1",
        name: "",
        description: "",
        billable: true,
        budget: {
          basis: "hours",
          amount: "",
          recurrence: "total",
          startsOn: "",
          billableOnly: true,
          alertPercent: "",
          hardStop: false,
        },
        rate: { amount: "", effectiveFrom: "2026-04-01" },
      },
    ]);
  });
});

describe("parseOnboardingFormData", () => {
  it("reads each project block and treats a missing checkbox as not billable", () => {
    const formData = new FormData();
    formData.set("mode", "new");
    formData.set("name", "Acme");
    formData.append("projectKey", "p1");
    formData.append("projectKey", "p3");
    formData.set("project-p1-name", "Website");
    formData.set("project-p1-billable", "on");
    formData.set("project-p1-budgetAmount", "40");
    formData.set("project-p1-budgetBasis", "hours");
    formData.set("project-p1-budgetRecurrence", "monthly");
    formData.set("project-p1-budgetBillableOnly", "on");
    formData.set("project-p1-rateAmount", "75.50");
    formData.set("project-p1-rateEffectiveFrom", "2026-04-02");
    formData.set("project-p3-name", "Internal");
    formData.set("project-p3-description", "Notes");

    const parsed = parseOnboardingFormData(formData, "2026-04-01");
    expect(parsed.client.name).toBe("Acme");
    expect(parsed.projects).toEqual([
      {
        key: "p1",
        name: "Website",
        description: "",
        billable: true,
        budget: {
          basis: "hours",
          amount: "40",
          recurrence: "monthly",
          startsOn: "",
          billableOnly: true,
          alertPercent: "",
          hardStop: false,
        },
        rate: { amount: "75.50", effectiveFrom: "2026-04-02" },
      },
      {
        key: "p3",
        name: "Internal",
        description: "Notes",
        billable: false,
        budget: {
          basis: "hours",
          amount: "",
          recurrence: "total",
          startsOn: "",
          billableOnly: false,
          alertPercent: "",
          hardStop: false,
        },
        rate: { amount: "", effectiveFrom: "2026-04-01" },
      },
    ]);
  });

  it("ignores repeated and malformed project keys", () => {
    const formData = new FormData();
    for (const key of ["p1", "p1", "__proto__", "x2"]) formData.append("projectKey", key);
    expect(parseOnboardingFormData(formData).projects.map((project) => project.key)).toEqual(["p1"]);
  });
});

describe("validateOnboardingInput", () => {
  it("normalizes the client and every project with the existing rules", () => {
    const input = values();
    input.client.name = "  Acme   Studios ";
    input.client.emailDraft = "Billing@Acme.test";
    input.projects = [
      {
        ...emptyOnboardingProject("p1", "2026-04-01"),
        name: "  New   site ",
        description: "  ",
        billable: false,
      },
    ];

    const result = validateOnboardingInput(input, "LKR");
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.client.mode !== "new") return;
    expect(result.data.client.data.name).toBe("Acme Studios");
    expect(result.data.client.data.emails).toEqual(["billing@acme.test"]);
    expect(result.data.projects).toEqual([
      { name: "New site", description: null, billable: false, budget: null, rate: null },
    ]);
  });

  it("reports client and project errors together, keyed by project block", () => {
    const input = values();
    input.client.name = " ";
    input.client.phone = "abc";
    input.projects.push(emptyOnboardingProject("p2", "2026-04-01"));

    const result = validateOnboardingInput(input, "LKR");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.client).toMatchObject({
      name: "Name is required.",
      phone: "Enter a valid phone number, or leave this blank.",
    });
    expect(result.errors.projects).toEqual({ p2: { name: "Name is required." } });
  });

  it("requires a choice in existing mode and ignores the hidden new-client fields", () => {
    const input = values();
    input.mode = "existing";
    input.client.name = "";
    const missing = validateOnboardingInput(input, "LKR");
    expect(missing).toMatchObject({ ok: false, errors: { existingClientId: "Choose a client." } });
    if (!missing.ok) expect(missing.errors.client).toBeUndefined();

    input.existingClientId = "client-1";
    expect(validateOnboardingInput(input, "LKR")).toMatchObject({
      ok: true,
      data: { client: { mode: "existing", id: "client-1" } },
    });
  });

  it("requires at least one project and caps one submission", () => {
    const none = values();
    none.projects = [];
    expect(validateOnboardingInput(none, "LKR")).toMatchObject({
      ok: false,
      errors: { form: "Add at least one project." },
    });

    const many = values();
    many.projects = Array.from({ length: ONBOARDING_PROJECT_MAX + 1 }, (_, index) => ({
      ...emptyOnboardingProject(`p${index + 1}`, "2026-04-01"),
      name: `Project ${index + 1}`,
    }));
    expect(validateOnboardingInput(many, "LKR")).toMatchObject({
      ok: false,
      errors: { form: `Register up to ${ONBOARDING_PROJECT_MAX} projects at a time.` },
    });
  });

  it("normalizes an optional hours budget and a project bill rate", () => {
    const input = values();
    input.projects[0].budget = {
      basis: "hours",
      amount: "12.50",
      recurrence: "weekly",
      startsOn: "2026-04-01",
      billableOnly: true,
      alertPercent: "80",
      hardStop: true,
    };
    input.projects[0].rate = { amount: "90.00", effectiveFrom: "2026-04-02" };

    const result = validateOnboardingInput(input, "LKR");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.projects[0]).toMatchObject({
      budget: {
        basis: "hours",
        amount: 45000,
        recurrence: "weekly",
        startsOn: "2026-04-01",
        billableOnly: true,
        alertPercent: 80,
        hardStop: true,
      },
      rate: { amountMinor: 9000, effectiveFrom: new Date("2026-04-02T00:00:00.000Z") },
    });
  });

  it("parses a cost budget and a rate in the client's currency, including zero-decimal JPY", () => {
    const input = values();
    input.client.currency = "JPY";
    input.projects[0].budget = {
      ...input.projects[0].budget,
      basis: "cost",
      amount: "1500",
    };
    input.projects[0].rate = { amount: "8000", effectiveFrom: "2026-04-01" };

    const result = validateOnboardingInput(input, "JPY");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.data.projects[0].budget?.amount).toBe(1500);
    expect(result.data.projects[0].rate?.amountMinor).toBe(8000);
  });

  it("rejects a JPY rate with decimals and a blank budget amount is left unset", () => {
    const input = values();
    input.projects[0].rate = { amount: "50.5", effectiveFrom: "2026-04-01" };
    const precise = validateOnboardingInput(input, "JPY");
    expect(precise.ok).toBe(false);
    if (precise.ok) return;
    expect(precise.errors.projects?.p1.rateAmount).toBe(rateCopy.amountWhole);

    input.projects[0].rate = { amount: "", effectiveFrom: "2026-04-01" };
    input.projects[0].budget.amount = "0";
    const zero = validateOnboardingInput(input, "USD");
    expect(zero.ok).toBe(false);
    if (zero.ok) return;
    expect(zero.errors.projects?.p1.budgetAmount).toBe(budgetCopy.amountRequired);
  });
});
