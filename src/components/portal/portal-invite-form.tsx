"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { portalCopy } from "@/lib/portal-copy";
import { ui } from "@/lib/ui";

export function PortalInviteForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch(`/api/portal/invites/${encodeURIComponent(token)}/accept`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password, confirmPassword }),
    });
    const payload = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(payload.error ?? portalCopy.inviteInvalid);
      return;
    }
    router.push("/portal");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-3">
      {error ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      ) : null}
      <label className="block text-sm font-medium text-ink">
        {portalCopy.passwordLabel}
        <input
          required
          type="password"
          minLength={8}
          className={`${ui.input} mt-1`}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <label className="block text-sm font-medium text-ink">
        {portalCopy.confirmPasswordLabel}
        <input
          required
          type="password"
          minLength={8}
          className={`${ui.input} mt-1`}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
      </label>
      <button type="submit" className={ui.primaryButton} disabled={pending}>
        {portalCopy.activateAccount}
      </button>
    </form>
  );
}
