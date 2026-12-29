import { getWorkspaceTimeZone } from "@/lib/bill-rates";
import { prisma } from "@/lib/db";
import { emailCopy } from "@/lib/email-copy";
import { testEmail } from "@/lib/email-templates";
import { invoiceMailCanSend, invoiceMailCaptureEnabled } from "@/lib/invoice-mail";
import { sendMail } from "@/lib/mailer";
import { can } from "@/lib/permissions";
import { takeTestEmailSlot } from "@/lib/rate-limit";

export type TestEmailState = { error: string | null; notice: string | null };

const failed = (error: string): TestEmailState => ({ error, notice: null });

/** Sends only to the signed-in owner or admin. It ignores the flow switches. */
export async function sendTestEmail(actor: { id: string; role: string }): Promise<TestEmailState> {
  if (!can(actor, "manageSettings")) return failed(emailCopy.denied);
  if (!invoiceMailCanSend()) return failed(emailCopy.testUnconfigured);
  const user = await prisma.user.findUnique({ where: { id: actor.id }, select: { email: true, name: true } });
  if (!user) return failed(emailCopy.denied);
  if (!takeTestEmailSlot(actor.id)) return failed(emailCopy.testRateLimited);
  const result = await sendMail(
    user.email,
    testEmail({ name: user.name, at: new Date(), timeZone: await getWorkspaceTimeZone() }),
  );
  if (result.outcome === "failed") return failed(emailCopy.testFailed(result.code));
  if (result.outcome === "unconfigured") return failed(emailCopy.testUnconfigured);
  return {
    error: null,
    notice: invoiceMailCaptureEnabled() ? emailCopy.testCaptured : emailCopy.testSent(user.email),
  };
}
