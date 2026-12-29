import { describe, expect, it } from "vitest";
import {
  emptyOnboardingProject,
  emptyOnboardingValues,
  ONBOARDING_PROJECT_MAX,
  parseOnboardingFormData,
  validateOnboardingInput,
} from "@/lib/onboarding-validation";

function values() {
  const base = emptyOnboardingValues("LKR");
  base.client.name = "Acme";
  base.projects[0].name = "Website";
  return base;
}

describe("onboarding defaults", () => {
  it("starts on a new client in the workspace currency with one billable project", () => {
    const empty = emptyOnboardingValues("LKR");
    expect(empty.mode).toBe("new");
    expect(empty.client.currency).toBe("LKR");
    expect(empty.projects).toEqual([{ key: "p1", name: "", description: "", billable: true }]);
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
    formData.set("project-p3-name", "Internal");
    formData.set("project-p3-description", "Notes");

    const parsed = parseOnboardingFormData(formData);
    expect(parsed.client.name).toBe("Acme");
    expect(parsed.projects).toEqual([
      { key: "p1", name: "Website", description: "", billable: true },
      { key: "p3", name: "Internal", description: "Notes", billable: false },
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
    input.projects = [{ key: "p1", name: "  New   site ", description: "  ", billable: false }];

    const result = validateOnboardingInput(input);
    expect(result.ok).toBe(true);
    if (!result.ok || result.data.client.mode !== "new") return;
    expect(result.data.client.data.name).toBe("Acme Studios");
    expect(result.data.client.data.emails).toEqual(["billing@acme.test"]);
    expect(result.data.projects).toEqual([{ name: "New site", description: null, billable: false }]);
  });

  it("reports client and project errors together, keyed by project block", () => {
    const input = values();
    input.client.name = " ";
    input.client.phone = "abc";
    input.projects.push(emptyOnboardingProject("p2"));

    const result = validateOnboardingInput(input);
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
    const missing = validateOnboardingInput(input);
    expect(missing).toMatchObject({ ok: false, errors: { existingClientId: "Choose a client." } });
    if (!missing.ok) expect(missing.errors.client).toBeUndefined();

    input.existingClientId = "client-1";
    expect(validateOnboardingInput(input)).toMatchObject({
      ok: true,
      data: { client: { mode: "existing", id: "client-1" } },
    });
  });

  it("requires at least one project and caps one submission", () => {
    const none = values();
    none.projects = [];
    expect(validateOnboardingInput(none)).toMatchObject({
      ok: false,
      errors: { form: "Add at least one project." },
    });

    const many = values();
    many.projects = Array.from({ length: ONBOARDING_PROJECT_MAX + 1 }, (_, index) => ({
      key: `p${index + 1}`,
      name: `Project ${index + 1}`,
      description: "",
      billable: true,
    }));
    expect(validateOnboardingInput(many)).toMatchObject({
      ok: false,
      errors: { form: `Register up to ${ONBOARDING_PROJECT_MAX} projects at a time.` },
    });
  });
});
