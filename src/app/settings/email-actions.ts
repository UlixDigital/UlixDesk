"use server";

import { revalidatePath } from "next/cache";
import { gateMutation } from "@/lib/auth";
import { emailCopy } from "@/lib/email-copy";
import { setEmailFlowEnabled } from "@/lib/email-settings";
import { sendTestEmail, type TestEmailState } from "@/lib/test-email";

export type EmailFlowState = { error: string | null };

export async function setEmailFlowAction(_previous: EmailFlowState, formData: FormData): Promise<EmailFlowState> {
  const gate = await gateMutation();
  if (!gate.ok) return { error: gate.error };
  try {
    const result = await setEmailFlowEnabled(
      gate.user,
      String(formData.get("flow") ?? ""),
      formData.get("enabled") === "true",
    );
    if (!result.ok) return { error: result.error };
  } catch {
    console.error("Failed to save an email notification setting");
    return { error: emailCopy.saveFailed };
  }
  revalidatePath("/settings");
  return { error: null };
}

export async function sendTestEmailAction(): Promise<TestEmailState> {
  const gate = await gateMutation();
  if (!gate.ok) return { error: gate.error, notice: null };
  return sendTestEmail(gate.user);
}
