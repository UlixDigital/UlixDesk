"use server";

import { revalidatePath } from "next/cache";
import { gateOnboarding } from "@/lib/auth";
import { saveOnboarding } from "@/lib/onboarding";
import {
  parseOnboardingFormData,
  validateOnboardingInput,
  type OnboardingState,
} from "@/lib/onboarding-validation";

export async function saveOnboardingAction(
  _previous: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const values = parseOnboardingFormData(formData);
  const gate = await gateOnboarding();
  if (!gate.ok) return { errors: { form: gate.error }, values, summary: null };
  const result = validateOnboardingInput(values);
  if (!result.ok) return { errors: result.errors, values: result.values, summary: null };

  let saved: Awaited<ReturnType<typeof saveOnboarding>>;
  try {
    saved = await saveOnboarding(result.data);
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
  revalidatePath("/onboarding");
  return { errors: {}, values, summary: saved.summary };
}
