import { invoiceCopy } from "@/lib/invoice-copy";
import { publicInvoiceHeaders, takePublicInvoiceRead } from "@/lib/invoice-public";
import { requestIp } from "@/lib/request-headers";
import { startInvoiceCheckout, stripePaymentsConfigured } from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Starts a Stripe Checkout Session for the invoice behind this client link.
 * The amount and currency come from the database. A missing Stripe config,
 * a bad token, or an invoice that is paid, void, or nothing due answers 404.
 */
export async function GET(_request: Request, context: { params: Promise<{ token: string }> }) {
  if (!stripePaymentsConfigured()) {
    return new Response("Not found", { status: 404, headers: publicInvoiceHeaders() });
  }
  const slot = await takePublicInvoiceRead(await requestIp());
  if (slot.limited) {
    const seconds = Math.max(1, Math.ceil((slot.retryAfterMs ?? 60_000) / 1000));
    return new Response(invoiceCopy.publicLimited, {
      status: 429,
      headers: publicInvoiceHeaders({ "Retry-After": String(seconds) }),
    });
  }
  const result = await startInvoiceCheckout((await context.params).token);
  if (!result.ok) {
    const status = result.reason === "stripe" ? 502 : 404;
    const body = result.reason === "stripe" ? "Payment could not be started." : "Not found";
    return new Response(body, { status, headers: publicInvoiceHeaders() });
  }
  return new Response(null, {
    status: 303,
    headers: publicInvoiceHeaders({ Location: result.url }),
  });
}
