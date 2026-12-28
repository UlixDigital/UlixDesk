import { PortalHeader } from "@/components/portal/portal-header";
import { getCurrentPortalCustomer } from "@/lib/portal-session";

export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const customer = await getCurrentPortalCustomer();
  return (
    <div className="min-h-screen bg-page text-ink">
      <PortalHeader customer={customer} />
      <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
