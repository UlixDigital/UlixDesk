import {
  emptyProjectFormValues,
  parseProjectFormData,
  validateProjectInput,
  type NormalizedProject,
  type ProjectFieldErrors,
} from "@/lib/project-validation";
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

export type OnboardingProjectValues = {
  /** Identifies one project block, so its errors stay with it when another is removed. */
  key: string;
  name: string;
  description: string;
  billable: boolean;
};

export type OnboardingValues = {
  mode: OnboardingMode;
  client: ClientFormValues;
  existingClientId: string;
  projects: OnboardingProjectValues[];
};

export type OnboardingErrors = {
  form?: string;
  client?: ClientFieldErrors;
  existingClientId?: string;
  projects?: Record<string, ProjectFieldErrors>;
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

export type NormalizedOnboarding = {
  client: { mode: "new"; data: NormalizedClient } | { mode: "existing"; id: string };
  projects: Array<Omit<NormalizedProject, "clientId">>;
};

export function emptyOnboardingProject(key: string): OnboardingProjectValues {
  const { name, description, billable } = emptyProjectFormValues;
  return { key, name, description, billable };
}

export function emptyOnboardingValues(currency: string): OnboardingValues {
  return {
    mode: "new",
    client: { ...emptyClientFormValues, currency },
    existingClientId: "",
    projects: [emptyOnboardingProject("p1")],
  };
}

const PROJECT_KEY = /^p[0-9]{1,6}$/;

export function parseOnboardingFormData(formData: FormData): OnboardingValues {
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
      return { key, name, description, billable };
    }),
  };
}

/** Checks the client and every project block, so one save reports all of the problems. */
export function validateOnboardingInput(
  input: OnboardingValues,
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
  const projectErrors: Record<string, ProjectFieldErrors> = {};
  for (const block of input.projects) {
    const result = validateProjectInput({
      name: block.name,
      description: block.description,
      billable: block.billable,
      clientId: "",
    });
    if (result.ok) {
      const { name, description, billable } = result.data;
      projects.push({ name, description, billable });
    } else {
      projectErrors[block.key] = result.errors;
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
