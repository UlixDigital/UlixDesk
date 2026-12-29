import type { Metadata } from "next";
import { AccessTokenSettings } from "@/components/access-token-settings";
import { ChangePasswordForm } from "@/components/change-password-form";
import { EmailNotificationsCard } from "@/components/email-notifications-card";
import { ExtensionDownloadCard } from "@/components/extension-download-card";
import { ThemeSettings } from "@/components/theme-settings";
import { WorkspaceCurrencyForm } from "@/components/workspace-currency-form";
import { WorkspaceTimeZoneForm } from "@/components/workspace-timezone-form";
import { listAccessTokens } from "@/lib/access-tokens";
import { getEmailFlowSettings } from "@/lib/email-settings";
import { readExtensionRelease } from "@/lib/extension-artifact";
import { getWorkspaceCurrency, getWorkspaceTimeZone } from "@/lib/bill-rates";
import { listExtensionSessions } from "@/lib/extension-session";
import { smtpStatus } from "@/lib/mailer";
import { getRequestTimeZone } from "@/lib/request-time-zone";
import { getCurrentUser } from "@/lib/session";
import { can } from "@/lib/permissions";

export const metadata: Metadata = {
  title: "Extension access",
};

export default async function SettingsPage() {
  const user = await getCurrentUser();
  const manager = Boolean(user && can(user, "manageSettings"));
  const [tokens, sessions, browserZone, currency, workspaceZone, extension, emailFlows] = await Promise.all([
    user ? listAccessTokens(user.id) : Promise.resolve([]),
    user ? listExtensionSessions(user.id) : Promise.resolve([]),
    getRequestTimeZone(),
    user && can(user, "viewFinancials") ? getWorkspaceCurrency() : Promise.resolve(null),
    manager ? getWorkspaceTimeZone() : Promise.resolve(null),
    readExtensionRelease(),
    manager ? getEmailFlowSettings() : Promise.resolve(null),
  ]);

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8">
      <ThemeSettings />
      <ExtensionDownloadCard build={extension} timeZone={browserZone ?? "UTC"} />
      {workspaceZone ? <WorkspaceTimeZoneForm timeZone={workspaceZone} /> : null}
      {currency ? <WorkspaceCurrencyForm currency={currency} /> : null}
      {user && emailFlows ? (
        <EmailNotificationsCard status={smtpStatus()} flows={emailFlows} testAddress={user.email} />
      ) : null}
      <ChangePasswordForm />
      <AccessTokenSettings
        timeZone={browserZone ?? "UTC"}
        sessions={sessions.map((session) => ({
          id: session.id,
          label: session.label,
          createdAt: session.createdAt.toISOString(),
          lastUsedAt: session.lastUsedAt?.toISOString() ?? null,
          revokedAt: session.revokedAt?.toISOString() ?? null,
        }))}
        tokens={tokens.map((token) => ({
          id: token.id,
          name: token.name,
          createdAt: token.createdAt.toISOString(),
          lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
          revokedAt: token.revokedAt?.toISOString() ?? null,
        }))}
      />
    </div>
  );
}
