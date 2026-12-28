"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { portalCopy } from "@/lib/portal-copy";
import { ui } from "@/lib/ui";

export function PortalLoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    const response = await fetch("/api/portal/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const payload = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(payload.error ?? portalCopy.invalidLogin);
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
        Email
        <input
          required
          type="email"
          className={`${ui.input} mt-1`}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <label className="block text-sm font-medium text-ink">
        {portalCopy.passwordLabel}
        <input
          required
          type="password"
          className={`${ui.input} mt-1`}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <button type="submit" className={ui.primaryButton} disabled={pending}>
        {portalCopy.signIn}
      </button>
    </form>
  );
}
