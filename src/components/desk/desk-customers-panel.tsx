"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { LocalDateTime } from "@/components/local-date-time";
import { linkEmailMessage, type EmailOutcome } from "@/lib/email-copy";
import { ui } from "@/lib/ui";

type Invite = {
  id: string;
  email: string;
  name: string;
  company: string | null;
  expiresAt: string;
  invitedBy: { name: string } | null;
};

type Customer = {
  id: string;
  email: string;
  name: string;
  company: string | null;
  active: boolean;
  ticketCount: number;
  createdAt: string;
};

export function DeskCustomersPanel({
  invites,
  customers,
}: {
  invites: Invite[];
  customers: Customer[];
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [error, setError] = useState("");
  const [inviteUrl, setInviteUrl] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, setPending] = useState(false);

  async function inviteCustomer(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setCopied(false);
    setEmailMessage("");
    const response = await fetch("/api/desk/customers/invites", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, email, company }),
    });
    const payload = await response.json();
    setPending(false);
    if (!response.ok) {
      setError(payload.error ?? "Could not create the invite.");
      return;
    }
    setInviteUrl(payload.inviteUrl);
    setEmailMessage(linkEmailMessage(payload.emailStatus as EmailOutcome, payload.invite.email));
    setName("");
    setEmail("");
    setCompany("");
    router.refresh();
  }

  async function copyLink() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
    } catch {
      const field = document.createElement("textarea");
      field.value = inviteUrl;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.left = "-9999px";
      document.body.appendChild(field);
      field.select();
      document.execCommand("copy");
      field.remove();
    }
    setCopied(true);
  }

  async function revoke(id: string) {
    await fetch(`/api/desk/customers/invites/${id}/revoke`, { method: "POST" });
    router.refresh();
  }

  async function setActive(id: string, active: boolean) {
    await fetch(`/api/desk/customers/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ active }),
    });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <form onSubmit={inviteCustomer} className="rounded-xl border border-slate-200 bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">Invite customer</h2>
        <p className="mt-1 text-sm text-slate-600">
          Creates a single-use invite link and emails it when email is set up. You can always copy the link.
        </p>
        {error ? (
          <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <label className="block text-sm font-medium text-ink">
            Name
            <input required className={`${ui.input} mt-1`} value={name} onChange={(event) => setName(event.target.value)} />
          </label>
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
            Company
            <input className={`${ui.input} mt-1`} value={company} onChange={(event) => setCompany(event.target.value)} />
          </label>
        </div>
        <button type="submit" className={`${ui.primaryButton} mt-4`} disabled={pending}>
          Create invite
        </button>
        {inviteUrl ? (
          <div className="mt-4 rounded-lg border border-slate-200 bg-page p-3">
            <p role="status" className="mb-2 text-sm text-slate-600">
              {emailMessage}
            </p>
            <p className="break-all text-sm text-ink">{inviteUrl}</p>
            <button type="button" className={`${ui.secondaryButton} mt-3`} onClick={copyLink}>
              {copied ? "Copied" : "Copy invite link"}
            </button>
          </div>
        ) : null}
      </form>

      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">Pending invites</h2>
        {invites.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Name</th>
                  <th className="py-2 pr-3 font-semibold">Email</th>
                  <th className="py-2 pr-3 font-semibold">Company</th>
                  <th className="py-2 pr-3 font-semibold">Invited by</th>
                  <th className="py-2 pr-3 font-semibold">Expires</th>
                  <th className="py-2 font-semibold"> </th>
                </tr>
              </thead>
              <tbody>
                {invites.map((invite) => (
                  <tr key={invite.id} className="border-b border-slate-200 last:border-0">
                    <td className="py-2 pr-3 text-ink">{invite.name}</td>
                    <td className="py-2 pr-3 text-slate-600">{invite.email}</td>
                    <td className="py-2 pr-3 text-slate-600">{invite.company ?? "—"}</td>
                    <td className="py-2 pr-3 text-slate-600">{invite.invitedBy?.name ?? "—"}</td>
                    <td className="py-2 pr-3 text-slate-600">
                      <LocalDateTime iso={invite.expiresAt} />
                    </td>
                    <td className="py-2">
                      <button type="button" className={ui.quietDangerButton} onClick={() => revoke(invite.id)}>
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-500">No pending invites.</p>
        )}
      </section>

      <section className="rounded-xl border border-slate-200 bg-surface p-5">
        <h2 className="text-sm font-semibold text-ink">Customers</h2>
        {customers.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Name</th>
                  <th className="py-2 pr-3 font-semibold">Email</th>
                  <th className="py-2 pr-3 font-semibold">Company</th>
                  <th className="py-2 pr-3 font-semibold">Tickets</th>
                  <th className="py-2 pr-3 font-semibold">Status</th>
                  <th className="py-2 pr-3 font-semibold">Created</th>
                  <th className="py-2 font-semibold"> </th>
                </tr>
              </thead>
              <tbody>
                {customers.map((customer) => (
                  <tr key={customer.id} className="border-b border-slate-200 last:border-0">
                    <td className="py-2 pr-3 text-ink">{customer.name}</td>
                    <td className="py-2 pr-3 text-slate-600">{customer.email}</td>
                    <td className="py-2 pr-3 text-slate-600">{customer.company ?? "—"}</td>
                    <td className="py-2 pr-3 text-slate-600">{customer.ticketCount}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={
                          customer.active
                            ? "rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800"
                            : "rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
                        }
                      >
                        {customer.active ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-slate-600">
                      <LocalDateTime iso={customer.createdAt} />
                    </td>
                    <td className="py-2">
                      <button
                        type="button"
                        className={customer.active ? ui.quietDangerButton : ui.secondaryButton}
                        onClick={() => setActive(customer.id, !customer.active)}
                      >
                        {customer.active ? "Deactivate" : "Reactivate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-sm text-slate-500">No customers yet.</p>
        )}
      </section>
    </div>
  );
}
