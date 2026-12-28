"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { UlixLogo } from "@/components/ulix-logo";
import { PortalThemeToggle } from "@/components/portal/portal-theme-toggle";
import { portalCopy } from "@/lib/portal-copy";
import { ui } from "@/lib/ui";

export function PortalHeader({
  customer,
}: {
  customer: { name: string; email: string } | null;
}) {
  const router = useRouter();

  async function signOut() {
    await fetch("/api/portal/auth/logout", { method: "POST" });
    router.push("/portal/login");
    router.refresh();
  }

  return (
    <header className="border-b border-slate-200 bg-surface">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <Link href={customer ? "/portal" : "/portal/login"} className="inline-flex items-center gap-3">
            <UlixLogo height={36} />
            <span className="text-sm font-semibold text-ink">{portalCopy.title}</span>
          </Link>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {customer ? (
            <>
              <nav className="flex items-center gap-3 text-sm">
                <Link href="/portal" className="font-medium text-ink hover:underline">
                  {portalCopy.myTickets}
                </Link>
                <Link href="/portal/new" className="font-medium text-accent hover:underline">
                  + {portalCopy.submitRequest}
                </Link>
              </nav>
              <div className="text-right text-xs text-slate-600">
                <p className="font-medium text-ink">{customer.name}</p>
                <p>{customer.email}</p>
              </div>
              <button type="button" className={ui.secondaryButton} onClick={signOut}>
                {portalCopy.signOut}
              </button>
            </>
          ) : null}
          <PortalThemeToggle />
        </div>
      </div>
    </header>
  );
}
