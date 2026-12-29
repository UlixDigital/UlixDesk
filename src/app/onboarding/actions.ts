"use server";

import { revalidatePath } from "next/cache";
import { gateOnboarding } from "@/lib/auth";
import { getWorkspaceCurrency, getWorkspaceTimeZone } from "@/lib/bill-rates";
import { onboardingCurrency, saveOnboarding } from "@/lib/onboarding";
import {
  parseOnboardingFormData,
  validateOnboardingInput,
  type OnboardingState,
} from "@/lib/onboarding-validation";
import { todayInTimeZone } from "@/lib/time-zone";

export async function saveOnboardingAction(
  _previous: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const timeZone = await getWorkspaceTimeZone();
  const today = todayInTimeZone(timeZone);
  const values = parseOnboardingFormData(formData, today);
  const gate = await gateOnboarding();
  if (!gate.ok) return { errors: { form: gate.error }, values, summary: null };
  const fallback = await getWorkspaceCurrency();
  const currency = await onboardingCurrency({
    mode: values.mode,
    clientCurrency: values.client.currency,
    existingClientId: values.existingClientId,
    fallback,
  });
  const result = validateOnboardingInput(values, currency);
  if (!result.ok) return { errors: result.errors, values: result.values, summary: null };

  let saved: Awaited<ReturnType<typeof saveOnboarding>>;
  try {
    saved = await saveOnboarding(result.data, gate.user.id);
  } catch (error) {
    console.error("Failed to onboard a client", error);
    return {
      errors: { form: "Something went wrong, so nothing was saved. Try again." },
      values,
      summary: null,
    };
  }
  if (!saved.ok) {
    return { errors: { existingClientId: saved.clientError }, values, summary: null };
  }

  revalidatePath("/clients");
  revalidatePath(`/clients/${saved.summary.client.id}/edit`);
  revalidatePath("/projects");
  for (const project of saved.summary.projects) {
    revalidatePath(`/projects/${project.id}/edit`);
  }
  revalidatePath("/onboarding");
  return { errors: {}, values, summary: saved.summary };
}
