import { AppShell } from "@/components/app-shell";
import { PermissionNote } from "@/components/permission-note";
import { denyManager } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { quotationCopy } from "@/lib/quotation-copy";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function QuotationsLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  denyManager(user, "viewFinancials");
  if (!user || !can(user, "viewFinancials")) {
    return (
      <AppShell>
        <PermissionNote message={quotationCopy.denied} />
      </AppShell>
    );
  }
  return <AppShell>{children}</AppShell>;
}
