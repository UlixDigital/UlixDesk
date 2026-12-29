import {
  isBudgetBasis,
  isBudgetRecurrence,
  parseAlertPercent,
  parseBudgetStart,
  parseHoursAmount,
  type BudgetBasis,
  type BudgetRecurrence,
} from "@/lib/budget-period";
import { budgetCopy } from "@/lib/budget-copy";
import { isCurrencyCode } from "@/lib/currencies";
import { parseRateInput } from "@/lib/money";
import {
  emptyProjectFormValues,
  parseProjectFormData,
  validateProjectInput,
  type NormalizedProject,
  type ProjectFieldErrors,
} from "@/lib/project-validation";
import { rateCopy } from "@/lib/rate-copy";
import { isRealCalendarDate } from "@/lib/time-zone";
import {
  emptyClientFormValues,
  parseClientFormData,
  validateClientInput,
  type ClientFieldErrors,
  type ClientFormValues,
  type NormalizedClient,
} from "@/lib/validation";

export const ONBOARDING_PROJECT_MAX = 20;

export type OnboardingMode = "new" | "existing";

export type OnboardingBudgetValues = {
  basis: string;
  amount: string;
  recurrence: string;
  startsOn: string;
  billableOnly: boolean;
  alertPercent: string;
  hardStop: boolean;
};

export type OnboardingRateValues = {
  amount: string;
  effectiveFrom: string;
};

export type OnboardingProjectValues = {
  /** Identifies one project block, so its errors stay with it when another is removed. */
  key: string;
  name: string;
  description: string;
  billable: boolean;
  budget: OnboardingBudgetValues;
  rate: OnboardingRateValues;
};

export type OnboardingValues = {
  mode: OnboardingMode;
  client: ClientFormValues;
  existingClientId: string;
  projects: OnboardingProjectValues[];
};

export type OnboardingProjectErrors = ProjectFieldErrors & {
  budgetBasis?: string;
  budgetAmount?: string;
  budgetRecurrence?: string;
  budgetStartsOn?: string;
  budgetAlertPercent?: string;
  rateAmount?: string;
  rateEffectiveFrom?: string;
};

export type OnboardingErrors = {
  form?: string;
  client?: ClientFieldErrors;
  existingClientId?: string;
  projects?: Record<string, OnboardingProjectErrors>;
};

export type OnboardingSummary = {
  client: { id: string; name: string; isNew: boolean };
  projects: Array<{ id: string; name: string; billable: boolean }>;
};

export type OnboardingState = {
  errors: OnboardingErrors;
  values: OnboardingValues;
  summary: OnboardingSummary | null;
};

export type NormalizedOnboardingBudget = {
  basis: BudgetBasis;
  amount: number;
  recurrence: BudgetRecurrence;
  startsOn: string | null;
  billableOnly: boolean;
  alertPercent: number | null;
  hardStop: boolean;
};

export type NormalizedOnboardingRate = {
  amountMinor: number;
  effectiveFrom: Date;
};

export type NormalizedOnboardingProject = Omit<NormalizedProject, "clientId"> & {
  budget: NormalizedOnboardingBudget | null;
  rate: NormalizedOnboardingRate | null;
};

export type NormalizedOnboarding = {
  client: { mode: "new"; data: NormalizedClient } | { mode: "existing"; id: string };
  projects: NormalizedOnboardingProject[];
};

export function emptyOnboardingBudget(): OnboardingBudgetValues {
  return {
    basis: "hours",
    amount: "",
    recurrence: "total",
    startsOn: "",
    billableOnly: true,
    alertPercent: "",
    hardStop: false,
  };
}

export function emptyOnboardingRate(today: string): OnboardingRateValues {
  return { amount: "", effectiveFrom: today };
}

export function emptyOnboardingProject(key: string, today = ""): OnboardingProjectValues {
  const { name, description, billable } = emptyProjectFormValues;
  return {
    key,
    name,
    description,
    billable,
    budget: emptyOnboardingBudget(),
    rate: emptyOnboardingRate(today),
  };
}

export function emptyOnboardingValues(currency: string, today = ""): OnboardingValues {
  return {
    mode: "new",
    client: { ...emptyClientFormValues, currency },
    existingClientId: "",
    projects: [emptyOnboardingProject("p1", today)],
  };
}

const PROJECT_KEY = /^p[0-9]{1,6}$/;


export function parseOnboardingFormData(formData: FormData, today = ""): OnboardingValues {
  const keys = new Set(
    formData
      .getAll("projectKey")
      .map((value) => String(value))
      .filter((key) => PROJECT_KEY.test(key)),
  );

  return {
    mode: formData.get("mode") === "existing" ? "existing" : "new",
    client: parseClientFormData(formData),
    existingClientId: String(formData.get("existingClientId") ?? ""),
    projects: [...keys].map((key) => {
      const block = new FormData();
      for (const field of ["name", "description", "billable"]) {
        const value = formData.get(`project-${key}-${field}`);
        if (value !== null) block.set(field, value);
      }
      const { name, description, billable } = parseProjectFormData(block);
      return {
        key,
        name,
        description,
        billable,
        budget: parseBudgetBlock(formData, key),
        rate: parseRateBlock(formData, key, today),
      };
    }),
  };
}

function parseBudgetBlock(formData: FormData, key: string): OnboardingBudgetValues {
  const read = (field: string) => String(formData.get(`project-${key}-${field}`) ?? "");
  return {
    basis: read("budgetBasis") || "hours",
    amount: read("budgetAmount"),
    recurrence: read("budgetRecurrence") || "total",
    startsOn: read("budgetStartsOn"),
    billableOnly: formData.get(`project-${key}-budgetBillableOnly`) === "on",
    alertPercent: read("budgetAlertPercent"),
    hardStop: formData.get(`project-${key}-budgetHardStop`) === "on",
  };
}

function parseRateBlock(formData: FormData, key: string, today: string): OnboardingRateValues {
  const amount = String(formData.get(`project-${key}-rateAmount`) ?? "");
  const effectiveFrom = String(formData.get(`project-${key}-rateEffectiveFrom`) ?? "");
  return { amount, effectiveFrom: effectiveFrom || today };
}

function budgetRequested(budget: OnboardingBudgetValues) {
  return budget.amount.trim().length > 0;
}

function rateRequested(rate: OnboardingRateValues) {
  return rate.amount.trim().length > 0;
}

function validateBudget(
  budget: OnboardingBudgetValues,
  currency: string,
): { ok: true; data: NormalizedOnboardingBudget } | { ok: false; errors: OnboardingProjectErrors } {
  const errors: OnboardingProjectErrors = {};
  if (!isBudgetBasis(budget.basis)) errors.budgetBasis = budgetCopy.basisInvalid;
  if (!isBudgetRecurrence(budget.recurrence)) errors.budgetRecurrence = budgetCopy.recurrenceInvalid;
  const start = parseBudgetStart(budget.startsOn);
  if (!start.ok) {
    errors.budgetStartsOn = start.range ? budgetCopy.startRange : budgetCopy.startInvalid;
  }
  const alert = parseAlertPercent(budget.alertPercent);
  if (!alert.ok) errors.budgetAlertPercent = budgetCopy.alertInvalid;

  let amount = 0;
  if (budget.basis === "hours") {
    const hours = parseHoursAmount(budget.amount);
    if (!hours.ok) {
      errors.budgetAmount =
        hours.reason === "precise"
          ? budgetCopy.amountHours
          : hours.reason === "large"
            ? budgetCopy.amountTooLarge
            : budgetCopy.amountRequired;
    } else {
      amount = hours.seconds;
    }
  } else if (budget.basis === "cost") {
    if (!isCurrencyCode(currency)) {
      errors.budgetAmount = budgetCopy.currencyMissing;
    } else {
      const parsed = parseRateInput(budget.amount, currency);
      if (!parsed.ok) {
        errors.budgetAmount =
          parsed.code === "RATE_TOO_PRECISE"
            ? parsed.error
            : parsed.error === rateCopy.amountTooLarge
              ? budgetCopy.amountTooLarge
              : budgetCopy.amountRequired;
      } else if (parsed.amountMinor <= 0) {
        errors.budgetAmount = budgetCopy.amountRequired;
      } else {
        amount = parsed.amountMinor;
      }
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  if (!isBudgetBasis(budget.basis) || !isBudgetRecurrence(budget.recurrence) || !start.ok || !alert.ok) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    data: {
      basis: budget.basis,
      amount,
      recurrence: budget.recurrence,
      startsOn: start.startsOn,
      billableOnly: budget.billableOnly,
      alertPercent: alert.percent,
      hardStop: budget.hardStop,
    },
  };
}

function parseEffectiveFrom(value: string): { ok: true; date: Date } | { ok: false; error: string } {
  const date = value.trim();
  if (!isRealCalendarDate(date)) return { ok: false, error: rateCopy.dateInvalid };
  const year = Number(date.slice(0, 4));
  if (year < 2000 || year > 2100) return { ok: false, error: rateCopy.dateOutOfRange };
  return { ok: true, date: new Date(`${date}T00:00:00.000Z`) };
}

function validateRate(
  rate: OnboardingRateValues,
  currency: string,
): { ok: true; data: NormalizedOnboardingRate } | { ok: false; errors: OnboardingProjectErrors } {
  const errors: OnboardingProjectErrors = {};
  if (!isCurrencyCode(currency)) {
    errors.rateAmount = rateCopy.currencyRequired;
  } else {
    const amount = parseRateInput(rate.amount, currency);
    if (!amount.ok) errors.rateAmount = amount.error;
    const date = parseEffectiveFrom(rate.effectiveFrom);
    if (!date.ok) errors.rateEffectiveFrom = date.error;
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    if (!amount.ok || !date.ok) return { ok: false, errors };
    return { ok: true, data: { amountMinor: amount.amountMinor, effectiveFrom: date.date } };
  }
  const date = parseEffectiveFrom(rate.effectiveFrom);
  if (!date.ok) errors.rateEffectiveFrom = date.error;
  return { ok: false, errors };
}

/** Checks the client and every project block, so one save reports all of the problems. */
export function validateOnboardingInput(
  input: OnboardingValues,
  currency: string,
):
  | { ok: true; data: NormalizedOnboarding }
  | { ok: false; errors: OnboardingErrors; values: OnboardingValues } {
  const errors: OnboardingErrors = {};
  let values = input;
  let client: NormalizedOnboarding["client"] | null = null;

  if (input.mode === "new") {
    const result = validateClientInput(input.client);
    if (result.ok) {
      client = { mode: "new", data: result.data };
    } else {
      errors.client = result.errors;
      values = { ...input, client: result.values };
    }
  } else {
    const id = input.existingClientId.trim();
    if (id) client = { mode: "existing", id };
    else errors.existingClientId = "Choose a client.";
  }

  const projects: NormalizedOnboarding["projects"] = [];
  const projectErrors: Record<string, OnboardingProjectErrors> = {};
  for (const block of input.projects) {
    const result = validateProjectInput({
      name: block.name,
      description: block.description,
      billable: block.billable,
      clientId: "",
    });
    const blockErrors: OnboardingProjectErrors = result.ok ? {} : { ...result.errors };
    let budget: NormalizedOnboardingBudget | null = null;
    let rate: NormalizedOnboardingRate | null = null;

    if (budgetRequested(block.budget)) {
      const checked = validateBudget(block.budget, currency);
      if (checked.ok) budget = checked.data;
      else Object.assign(blockErrors, checked.errors);
    }
    if (rateRequested(block.rate)) {
      const checked = validateRate(block.rate, currency);
      if (checked.ok) rate = checked.data;
      else Object.assign(blockErrors, checked.errors);
    }

    if (Object.keys(blockErrors).length > 0) {
      projectErrors[block.key] = blockErrors;
    } else if (result.ok) {
      const { name, description, billable } = result.data;
      projects.push({ name, description, billable, budget, rate });
    }
  }
  if (Object.keys(projectErrors).length > 0) errors.projects = projectErrors;

  if (input.projects.length === 0) {
    errors.form = "Add at least one project.";
    values = { ...values, projects: [emptyOnboardingProject("p1")] };
  } else if (input.projects.length > ONBOARDING_PROJECT_MAX) {
    errors.form = `Register up to ${ONBOARDING_PROJECT_MAX} projects at a time.`;
  }

  if (!client || Object.keys(errors).length > 0) {
    return { ok: false, errors, values };
  }

  return { ok: true, data: { client, projects } };
}
