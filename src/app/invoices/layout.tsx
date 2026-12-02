import { AppShell } from "@/components/app-shell";
import { PermissionNote } from "@/components/permission-note";
import { denyManager } from "@/lib/auth";
import { invoiceCopy } from "@/lib/invoice-copy";
import { can } from "@/lib/permissions";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function InvoicesLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  denyManager(user, "viewFinancials");
  if (!user || !can(user, "viewFinancials")) {
    return (
      <AppShell>
        <PermissionNote message={invoiceCopy.denied} />
      </AppShell>
    );
  }
  return <AppShell>{children}</AppShell>;
}
