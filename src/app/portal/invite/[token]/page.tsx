import type { Metadata } from "next";
import { PortalInviteForm } from "@/components/portal/portal-invite-form";
import { findUsableInvite } from "@/lib/portal-customers";
import { portalCopy } from "@/lib/portal-copy";

export const metadata: Metadata = {
  title: "Activate account",
};

export default async function PortalInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const invite = await findUsableInvite(token);
  if (!invite) {
    return (
      <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-surface p-6 shadow-sm">
        <h1 className="text-2xl font-semibold text-ink">Invite unavailable</h1>
        <p className="mt-2 text-sm text-slate-600">{portalCopy.inviteInvalid}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-surface p-6 shadow-sm">
      <h1 className="text-2xl font-semibold text-ink">{portalCopy.activateAccount}</h1>
      <p className="mt-1 text-sm text-slate-600">{portalCopy.activateIntro}</p>
      <dl className="mt-4 space-y-1 text-sm">
        <div>
          <dt className="text-slate-500">Name</dt>
          <dd className="text-ink">{invite.name}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Email</dt>
          <dd className="text-ink">{invite.email}</dd>
        </div>
      </dl>
      <PortalInviteForm token={token} />
    </div>
  );
}
