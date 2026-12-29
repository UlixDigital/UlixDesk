import type { Metadata } from "next";
import { forbidden } from "next/navigation";
import { ClientOnboarding } from "@/components/client-onboarding";
import { PermissionNote } from "@/components/permission-note";
import { authCopy } from "@/lib/auth-copy";
import { getWorkspaceCurrency, getWorkspaceTimeZone } from "@/lib/bill-rates";
import { listOnboardingClients } from "@/lib/onboarding";
import { can } from "@/lib/permissions";
import { getCurrentUser } from "@/lib/session";
import { todayInTimeZone } from "@/lib/time-zone";

export const metadata: Metadata = {
  title: "Client Onboarding",
};

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  // The layout sends a signed-out visitor to sign in. A 403 here would race that redirect.
  if (!user) return <PermissionNote message={authCopy.manageDenied} />;
  if (!can(user, "onboardClients")) forbidden();
  const [clients, currency, timeZone] = await Promise.all([
    listOnboardingClients(),
    getWorkspaceCurrency(),
    getWorkspaceTimeZone(),
  ]);
  return (
    <ClientOnboarding
      clients={clients}
      defaultCurrency={currency}
      timeZone={timeZone}
      today={todayInTimeZone(timeZone)}
      canManageClients={can(user, "manageClients")}
    />
  );
}
