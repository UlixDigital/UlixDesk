import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UlixLogo } from "@/components/ulix-logo";
import { getWorkspaceTimeZone } from "@/lib/bill-rates";
import { isOverdue } from "@/lib/invoice-balance";
import { invoiceCopy, invoiceStatusLabel } from "@/lib/invoice-copy";
import {
  amountDueMinor,
  formatInvoiceDate,
  formatPercentBps,
  invoiceLineDetail,
  invoiceLineQuantity,
} from "@/lib/invoice-money";
import { findPublicInvoice, takePublicInvoiceRead } from "@/lib/invoice-public";
import { formatMoney } from "@/lib/money";
import { utcDateKey } from "@/lib/rates";
import { normalizeInvoiceText } from "@/lib/invoice-text";
import { requestIp } from "@/lib/request-headers";
import { stripePayAvailable } from "@/lib/stripe";
import { todayInTimeZone } from "@/lib/time-zone";
import { ui } from "@/lib/ui";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Invoice",
  robots: { index: false, follow: false },
};

export default async function PublicInvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ paid?: string; canceled?: string }>;
}) {
  const slot = await takePublicInvoiceRead(await requestIp());
  if (slot.limited) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16">
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {invoiceCopy.publicLimited}
        </p>
      </main>
    );
  }
  const { token } = await params;
  const query = await searchParams;
  const invoice = await findPublicInvoice(token);
  if (!invoice) notFound();
  const dueMinor = amountDueMinor(invoice.totalMinor, invoice.paidMinor);
  const showPay = stripePayAvailable({ status: invoice.status, dueMinor });
  const paidNotice = query.paid === "1";
  const canceledNotice = !paidNotice && query.canceled === "1";
  const overdue = isOverdue({
    dueDate: utcDateKey(invoice.dueDate),
    today: todayInTimeZone(await getWorkspaceTimeZone()),
    dueMinor,
  });
  const notes = normalizeInvoiceText(invoice.notes);
  const bankDetails = normalizeInvoiceText(invoice.bankDetails);
  const quantityHeader = invoice.lines.some((line) => line.quantityKind === "item") ? invoiceCopy.qty : invoiceCopy.hours;
  const rows = [
    [invoiceCopy.subtotal, formatMoney(invoice.subtotalMinor, invoice.currency)],
    ...(invoice.discountMinor > 0 ? [[invoiceCopy.discount, formatMoney(-invoice.discountMinor, invoice.currency)]] : []),
    ...(invoice.taxEnabled
      ? [[`${invoice.taxLabel} (${formatPercentBps(invoice.taxRateBps)})`, formatMoney(invoice.taxMinor, invoice.currency)]]
      : []),
    [invoiceCopy.total, formatMoney(invoice.totalMinor, invoice.currency)],
    [invoiceCopy.paid, formatMoney(invoice.paidMinor, invoice.currency)],
    [invoiceCopy.amountDue, formatMoney(dueMinor, invoice.currency)],
  ];
  return (
    <main id="public-invoice" className="mx-auto w-full max-w-3xl px-4 py-10">
      <header id="public-invoice-header" className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p id="public-invoice-status" className="text-sm font-medium text-slate-500">
            {invoiceStatusLabel(invoice.status)}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink">Invoice {invoice.number}</h1>
          <p className="mt-1 text-sm text-slate-600">{invoice.clientName}</p>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-3 sm:items-end">
          <UlixLogo height={36} />
          <div className="flex flex-wrap gap-2">
            {showPay ? (
              <a id="pay-invoice" href={`/v/${encodeURIComponent(token)}/pay`} className={ui.primaryButton}>
                {invoiceCopy.payInvoice}
              </a>
            ) : null}
            <a href={`/v/${encodeURIComponent(token)}/pdf`} className={ui.secondaryButton}>
              {invoiceCopy.publicDownload}
            </a>
          </div>
        </div>
      </header>
      {paidNotice ? (
        <p id="public-invoice-paid-notice" role="status" className="mt-6 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950">
          {invoiceCopy.paySubmitted}
        </p>
      ) : null}
      {canceledNotice ? (
        <p id="public-invoice-canceled-notice" role="status" className="mt-6 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-800">
          {invoiceCopy.payCanceled}
        </p>
      ) : null}
      {overdue ? (
        <p id="public-invoice-overdue" role="status" className="mt-6 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-950">
          {invoiceCopy.publicOverdue}
        </p>
      ) : null}
      {invoice.status === "void" ? (
        <p role="status" className="mt-6 rounded-xl border border-slate-300 bg-slate-100 px-4 py-3 text-sm font-medium text-slate-800">
          {invoiceCopy.publicVoid}
        </p>
      ) : null}
      <dl className="mt-6 grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
        <div>
          <dt className="text-slate-500">{invoiceCopy.issueDate}</dt>
          <dd>{formatInvoiceDate(utcDateKey(invoice.issueDate))}</dd>
        </div>
        <div>
          <dt className="text-slate-500">{invoiceCopy.dueDate}</dt>
          <dd>{formatInvoiceDate(utcDateKey(invoice.dueDate))}</dd>
        </div>
      </dl>
      {invoice.poNumber ? <p className="mt-4 text-sm text-slate-700">PO {invoice.poNumber}</p> : null}
      <div className="mt-6 overflow-x-auto rounded-xl border border-slate-200 bg-surface">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="px-4 py-3 font-medium">{invoiceCopy.description}</th>
              <th className="px-4 py-3 font-medium">{quantityHeader}</th>
              <th className="px-4 py-3 font-medium">{invoiceCopy.unitPrice}</th>
              <th className="px-4 py-3 font-medium">{invoiceCopy.amount}</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((line, index) => {
              const detail = invoiceLineDetail({
                detail: line.detail,
                rangeStart: line.rangeStart ? utcDateKey(line.rangeStart) : null,
                rangeEnd: line.rangeEnd ? utcDateKey(line.rangeEnd) : null,
              });
              return (
              <tr key={`${line.title}-${index}`} className="border-t border-slate-200">
                <td className="px-4 py-3">
                  <p className="font-medium text-ink">{line.title}</p>
                  {detail ? <p className="text-slate-500">{detail}</p> : null}
                </td>
                <td className="px-4 py-3">{invoiceLineQuantity(line)}</td>
                <td className="px-4 py-3">{formatMoney(line.unitPriceMinor, invoice.currency)}</td>
                <td className="px-4 py-3">{formatMoney(line.amountMinor, invoice.currency)}</td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <dl className="mt-4 ml-auto w-full max-w-xs space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className={`flex justify-between ${label === invoiceCopy.amountDue ? "rounded bg-slate-50 px-2 py-1 font-semibold" : ""}`}
          >
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {notes.trim() ? (
        <section className="mt-6">
          <h2 className="text-sm font-semibold text-ink">{invoiceCopy.notes}</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{notes}</p>
        </section>
      ) : null}
      {bankDetails.trim() ? (
        <section className="mt-6">
          <h2 className="text-sm font-semibold text-ink">{invoiceCopy.bank}</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{bankDetails}</p>
        </section>
      ) : null}
    </main>
  );
}
