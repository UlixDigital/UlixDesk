import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PortalLoginForm } from "@/components/portal/portal-login-form";
import { portalCopy } from "@/lib/portal-copy";
import { getCurrentPortalCustomer } from "@/lib/portal-session";

export const metadata: Metadata = {
  title: "Sign in",
};

export default async function PortalLoginPage() {
  const customer = await getCurrentPortalCustomer();
  if (customer) redirect("/portal");
  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-surface p-6 shadow-sm">
      <h1 className="text-2xl font-semibold text-ink">{portalCopy.signIn}</h1>
      <p className="mt-1 text-sm text-slate-600">{portalCopy.loginIntro}</p>
      <p className="mt-2 text-sm text-slate-600">{portalCopy.inviteOnly}</p>
      <PortalLoginForm />
    </div>
  );
}
