"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DeskDropzone } from "@/components/desk/desk-dropzone";
import { DeskRichTextEditor } from "@/components/desk/desk-rich-text";
import { deskCopy } from "@/lib/desk-copy";
import { DESK_TICKET_URGENCIES, deskUrgencyMeta } from "@/lib/desk-workflow";
import { ui } from "@/lib/ui";

export type DeskReporterOption = {
  id: string;
  name: string;
  email: string;
  company: string | null;
};

export function DeskCreateForm({
  defaultEmail,
  customers,
}: {
  defaultEmail: string;
  customers: DeskReporterOption[];
}) {
  const router = useRouter();
  const initialCustomer = customers.find((customer) => customer.email.toLowerCase() === defaultEmail.trim().toLowerCase());
  const [customerId, setCustomerId] = useState(initialCustomer?.id ?? "");
  const [explicitCustomer, setExplicitCustomer] = useState(false);
  const [reporterEmail, setReporterEmail] = useState(defaultEmail);
  const [summary, setSummary] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [detailsHtml, setDetailsHtml] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [urgency, setUrgency] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  const customersByEmail = useMemo(() => {
    const map = new Map<string, DeskReporterOption>();
    for (const customer of customers) map.set(customer.email.toLowerCase(), customer);
    return map;
  }, [customers]);

  function matchCustomer(email: string) {
    return customersByEmail.get(email.trim().toLowerCase()) ?? null;
  }

  function onCustomerChange(nextId: string) {
    setCustomerId(nextId);
    setExplicitCustomer(Boolean(nextId));
    const selected = customers.find((customer) => customer.id === nextId);
    if (selected) setReporterEmail(selected.email);
  }

  function onEmailChange(nextEmail: string) {
    setReporterEmail(nextEmail);
    const selected = customers.find((customer) => customer.id === customerId);
    if (selected && selected.email.toLowerCase() === nextEmail.trim().toLowerCase()) {
      return;
    }
    if (explicitCustomer) setExplicitCustomer(false);
    const matched = matchCustomer(nextEmail);
    setCustomerId(matched?.id ?? "");
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const created = await fetch("/api/desk/tickets", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          reporterEmail,
          customerId: customerId || undefined,
          summary,
          websiteUrl,
          detailsHtml,
          dueDate,
          urgency,
        }),
      });
      const body = await created.json();
      if (!created.ok) {
        setError(body.error ?? "Could not create the ticket.");
        return;
      }
      if (files.length) {
        const form = new FormData();
        for (const file of files) form.append("attachment", file);
        const uploaded = await fetch(`/api/desk/tickets/${body.ticket.id}/attachments`, {
          method: "POST",
          body: form,
        });
        const uploadBody = await uploaded.json();
        if (!uploaded.ok) {
          setError(uploadBody.error ?? "Ticket created, but the attachment failed.");
          router.push(`/desk/${body.ticket.id}`);
          return;
        }
      }
      router.push(`/desk/${body.ticket.id}`);
      router.refresh();
    } catch {
      setError("Could not create the ticket.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-surface p-4">
      {error ? (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      ) : null}
      <label className="block text-sm font-medium text-ink">
        {deskCopy.customerReporterLabel}
        <select
          className={`${ui.select} mt-1`}
          value={customerId}
          onChange={(event) => onCustomerChange(event.target.value)}
        >
          <option value="">{deskCopy.manualReporter}</option>
          {customers.map((customer) => (
            <option key={customer.id} value={customer.id}>
              {customer.name} · {customer.email}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-ink">
        {deskCopy.emailLabel}
        <input
          required
          type="email"
          className={`${ui.input} mt-1`}
          value={reporterEmail}
          onChange={(event) => onEmailChange(event.target.value)}
        />
      </label>
      <label className="block text-sm font-medium text-ink">
        {deskCopy.summaryLabel}
        <input
          required
          className={`${ui.input} mt-1`}
          value={summary}
          onChange={(event) => setSummary(event.target.value)}
        />
      </label>
      <label className="block text-sm font-medium text-ink">
        {deskCopy.websiteLabel}
        <input
          type="url"
          className={`${ui.input} mt-1`}
          value={websiteUrl}
          onChange={(event) => setWebsiteUrl(event.target.value)}
        />
      </label>
      <div>
        <p className="text-sm font-medium text-ink">{deskCopy.detailsLabel}</p>
        <div className="mt-1">
          <DeskRichTextEditor value={detailsHtml} onChange={setDetailsHtml} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm font-medium text-ink">
          {deskCopy.dueDateLabel}
          <input
            type="date"
            className={`${ui.input} mt-1`}
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </label>
        <label className="block text-sm font-medium text-ink">
          {deskCopy.urgencyLabel}
          <select
            className={`${ui.select} mt-1`}
            value={urgency}
            onChange={(event) => setUrgency(event.target.value)}
          >
            <option value="">None</option>
            {DESK_TICKET_URGENCIES.map((value) => (
              <option key={value} value={value}>
                {deskUrgencyMeta[value].label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div>
        <p className="text-sm font-medium text-ink">{deskCopy.attachmentLabel}</p>
        <div className="mt-1">
          <DeskDropzone files={files} onChange={setFiles} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={ui.primaryButton} disabled={pending}>
          {deskCopy.createSubmit}
        </button>
        <button type="button" className={ui.secondaryButton} onClick={() => router.push("/desk")}>
          {deskCopy.cancel}
        </button>
      </div>
    </form>
  );
}
