/** User-facing copy for Settings → Email Notifications and the flows it controls. */

export const EMAIL_FLOWS = ["invoices", "portalInvites", "ticketUpdates", "teamInvites"] as const;
export type EmailFlow = (typeof EMAIL_FLOWS)[number];

export function isEmailFlow(value: string): value is EmailFlow {
  return (EMAIL_FLOWS as readonly string[]).includes(value);
}

export type EmailOutcome = "sent" | "paused" | "unconfigured" | "failed";

export const emailCopy = {
  title: "Email Notifications",
  intro: "Turn each email flow on or off for the whole workspace. Changes apply right away.",
  configured: (from: string) => `Configured: ${from}`,
  notConfigured: "Not configured",
  captureOnly: "Test capture: nothing is sent",
  on: "On",
  off: "Off",
  flows: {
    invoices: {
      label: "Invoices & Quotations",
      description: "Email invoices and quotations to Clients. When off, Send is refused.",
    },
    portalInvites: {
      label: "Customer Support Portal Invites",
      description: "Email a customer their invite link when you invite them.",
    },
    ticketUpdates: {
      label: "Support Ticket & Customer Comment Updates",
      description:
        "Email customers about Customer Comments, and staff about new portal tickets and replies. Internal Notes are never emailed.",
    },
    teamInvites: {
      label: "Team Member Invites & Password Resets",
      description: "Email set-password links to team members.",
    },
  },
  sendTest: "Send test email",
  sendingTest: "Sending…",
  testHint: (email: string) => `Sends a short test message to ${email}.`,
  testUnconfigured: "Add the SMTP settings on the server to send a test email.",
  testSent: (email: string) => `Test email sent to ${email}.`,
  testCaptured: "Test capture is on. The message was recorded and not sent.",
  testFailed: (code: string | null) =>
    `The test email could not be sent${code ? ` (${code})` : ""}. Check the SMTP settings on the server.`,
  testRateLimited: "A test email was just sent. Wait 30 seconds and try again.",
  denied: "Only owners and admins can manage email notifications.",
  invalidFlow: "Choose a valid email setting.",
  saveFailed: "That setting could not be saved. Try again.",
  invoicesPaused:
    "Invoice and quotation email is paused in Settings → Email Notifications. Copy link and PDF still work.",
} as const;

/** What to tell the person who created a link, when UlixDesk tried to email it. */
export function linkEmailMessage(outcome: EmailOutcome | "skipped", email: string) {
  if (outcome === "sent") return `Emailed to ${email}. The link below still works as a backup.`;
  if (outcome === "paused") return "Email is paused in Settings. Copy the link and share it yourself.";
  if (outcome === "unconfigured") return "Email is not set up. Copy the link and share it yourself.";
  if (outcome === "skipped") return "Nothing was emailed. Copy the link and share it yourself.";
  return "The email could not be sent. Copy the link and share it yourself.";
}
