import { Prisma } from "@prisma/client";
import Stripe from "stripe";
import { getWorkspaceTimeZone } from "@/lib/bill-rates";
import { prisma } from "@/lib/db";
import { statusForPayments } from "@/lib/invoice-balance";
import { dateColumn } from "@/lib/invoice-form";
import { hashViewToken, viewTokenBytes, viewTokenHashesMatch } from "@/lib/invoice-view-token";
import { formatMoney } from "@/lib/money";
import { publicOrigin } from "@/lib/auth";
import { fromStripeMinorUnits, toStripeMinorUnits } from "@/lib/stripe-money";
import { todayInTimeZone } from "@/lib/time-zone";

/**
 * Checkout Session API version.
 * `2026-09-30.endive` (the stripe 23 default, `2026-11-18.endive`) rejects
 * `payment_method_types` and replaces it with `allowed_payment_method_types`,
 * which only filters dynamic methods. That filter still offered Bank and Klarna.
 * `2026-08-26.dahlia` is the last version that accepts the static card list.
 */
export const STRIPE_API_VERSION = "2026-08-26.dahlia";

function envValue(name: string) {
  const value = process.env[name]?.trim() ?? "";
  return value.length > 0 ? value : null;
}

/** Unset or anything other than `false` shows Apple Pay and Google Pay. */
export function stripeCardWalletsEnabled() {
  return process.env.STRIPE_CARD_WALLETS?.trim().toLowerCase() !== "false";
}

export function readStripeSecretKey() {
  return envValue("STRIPE_SECRET_KEY");
}

export function readStripeWebhookSecret() {
  return envValue("STRIPE_WEBHOOK_SECRET");
}

/** Both secrets are required. A blank value keeps Pay invoice off. */
export function stripePaymentsConfigured() {
  return readStripeSecretKey() !== null && readStripeWebhookSecret() !== null;
}

/**
 * The public button and the email pay link.
 * Paid, void, draft, and a zero balance stay off, as does an unset Stripe env.
 */
export function stripePayAvailable(input: { status: string; dueMinor: number }) {
  if (!stripePaymentsConfigured()) return false;
  if (!Number.isInteger(input.dueMinor) || input.dueMinor <= 0) return false;
  if (input.status === "paid" || input.status === "void" || input.status === "draft") return false;
  return true;
}

export function invoicePayUrl(clientUrl: string) {
  return `${clientUrl.replace(/\/$/, "")}/pay`;
}

const LINE_ITEM_NAME_MAX = 250;

export function stripeLineItemName(number: string, clientName: string) {
  const client = clientName.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim() || "Client";
  const name = `Invoice ${number} — ${client}`;
  return name.length > LINE_ITEM_NAME_MAX ? `${name.slice(0, LINE_ITEM_NAME_MAX - 1)}…` : name;
}

export type InvoiceCheckoutParams = {
  mode: "payment";
  /** Static card list. Not the dynamic `allowed_payment_method_types` filter. */
  payment_method_types: ["card"];
  /** Keep the charge in the invoice currency. Do not localize it. */
  adaptive_pricing: { enabled: false };
  wallet_options: {
    link: { display: "never" };
    apple_pay: { display: "auto" | "never" };
    google_pay: { display: "auto" | "never" };
  };
  line_items: [
    {
      quantity: 1;
      price_data: {
        currency: string;
        unit_amount: number;
        product_data: { name: string };
      };
    },
  ];
  metadata: { invoiceId: string };
  payment_intent_data: { metadata: { invoiceId: string } };
  success_url: string;
  cancel_url: string;
};

/**
 * Checkout settings from the invoice row. Amount and currency are the stored
 * balance, never a value from the request. Null when the amount cannot be
 * charged (zero, or a currency Stripe and this app do not share).
 */
export function invoiceCheckoutParams(input: {
  invoiceId: string;
  number: string;
  clientName: string;
  currency: string;
  dueMinor: number;
  successUrl: string;
  cancelUrl: string;
}): InvoiceCheckoutParams | null {
  if (!Number.isInteger(input.dueMinor) || input.dueMinor <= 0) return null;
  const unitAmount = toStripeMinorUnits(input.dueMinor, input.currency);
  if (unitAmount === null || unitAmount <= 0) return null;
  const invoiceId = input.invoiceId;
  const cardWalletDisplay = stripeCardWalletsEnabled() ? "auto" : "never";
  return {
    mode: "payment",
    payment_method_types: ["card"],
    adaptive_pricing: { enabled: false },
    wallet_options: {
      // Link is always hidden. Apple Pay and Google Pay use the same display
      // values. Unset STRIPE_CARD_WALLETS leaves those two on (`auto`).
      link: { display: "never" },
      apple_pay: { display: cardWalletDisplay },
      google_pay: { display: cardWalletDisplay },
    },
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: input.currency.trim().toLowerCase(),
          unit_amount: unitAmount,
          product_data: { name: stripeLineItemName(input.number, input.clientName) },
        },
      },
    ],
    metadata: { invoiceId },
    payment_intent_data: { metadata: { invoiceId } },
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
  };
}

type CheckoutSessionResult = { id: string; url: string | null };

type CheckoutCreator = (params: InvoiceCheckoutParams) => Promise<CheckoutSessionResult>;

let testCheckout: CheckoutCreator | null = null;

/** Tests install this. Production never does, and Vitest refuses a live Stripe call. */
export function setStripeCheckoutForTests(create: CheckoutCreator | null) {
  if (process.env.VITEST !== "true") {
    throw new Error("The Stripe checkout client can only be replaced in tests.");
  }
  testCheckout = create;
}

async function createCheckoutSession(params: InvoiceCheckoutParams): Promise<CheckoutSessionResult> {
  if (testCheckout) return testCheckout(params);
  if (process.env.VITEST === "true") {
    throw new Error("Refusing to call Stripe from tests.");
  }
  const key = readStripeSecretKey();
  if (!key) throw new Error("Stripe is not configured.");
  const stripe = new Stripe(key, {
    apiVersion: STRIPE_API_VERSION as Stripe.LatestApiVersion,
  });
  const session = await stripe.checkout.sessions.create(params as Stripe.Checkout.SessionCreateParams);
  return { id: session.id, url: session.url };
}

type PayableInvoice = {
  id: string;
  number: string;
  status: string;
  currency: string;
  totalMinor: number;
  clientName: string;
  dueMinor: number;
};

async function loadPayableInvoice(token: string): Promise<PayableInvoice | null> {
  if (!viewTokenBytes(token)) return null;
  const tokenHash = hashViewToken(token);
  return prisma.$transaction(async (tx) => {
    const row = await tx.invoice.findUnique({
      where: { viewTokenHash: tokenHash },
      include: {
        client: { select: { name: true } },
        payments: { select: { amountMinor: true } },
      },
    });
    if (!row?.viewTokenHash || !viewTokenHashesMatch(tokenHash, row.viewTokenHash)) return null;
    const paidMinor = row.payments.reduce((sum, payment) => sum + payment.amountMinor, 0);
    const dueMinor = row.totalMinor - paidMinor;
    if (!stripePayAvailable({ status: row.status, dueMinor })) return null;
    return {
      id: row.id,
      number: row.number,
      status: row.status,
      currency: row.currency,
      totalMinor: row.totalMinor,
      clientName: row.client.name,
      dueMinor,
    };
  });
}

export async function startInvoiceCheckout(
  token: string,
): Promise<{ ok: true; url: string } | { ok: false; reason: "not-found" | "stripe" }> {
  if (!stripePaymentsConfigured()) return { ok: false, reason: "not-found" };
  const invoice = await loadPayableInvoice(token);
  if (!invoice) return { ok: false, reason: "not-found" };
  const origin = await publicOrigin();
  const page = `${origin}/v/${encodeURIComponent(token)}`;
  const params = invoiceCheckoutParams({
    invoiceId: invoice.id,
    number: invoice.number,
    clientName: invoice.clientName,
    currency: invoice.currency,
    dueMinor: invoice.dueMinor,
    successUrl: `${page}?paid=1`,
    cancelUrl: `${page}?canceled=1`,
  });
  if (!params) return { ok: false, reason: "not-found" };
  try {
    const session = await createCheckoutSession(params);
    if (!session.url) return { ok: false, reason: "stripe" };
    return { ok: true, url: session.url };
  } catch {
    return { ok: false, reason: "stripe" };
  }
}

function paymentIntentId(session: Stripe.Checkout.Session) {
  const value = session.payment_intent;
  if (typeof value === "string" && value.startsWith("pi_")) return value;
  if (value && typeof value === "object" && typeof value.id === "string" && value.id.startsWith("pi_")) {
    return value.id;
  }
  return null;
}

function invoiceIdFromSession(session: Stripe.Checkout.Session) {
  const id = session.metadata?.invoiceId?.trim() ?? "";
  if (!id || id.length > 64 || !/^[\w-]+$/.test(id)) return null;
  return id;
}

function isUniqueViolation(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

type RecordOutcome = "applied" | "duplicate" | "ignored" | "conflict";

/**
 * Records one Stripe charge against the invoice. The amount is the webhook
 * amount converted back to invoice minor units. A second delivery of the same
 * PaymentIntent hits the unique constraint and is a duplicate.
 */
export async function recordStripeCharge(input: {
  invoiceId: string;
  paymentIntentId: string;
  amountMinor: number;
  currency: string;
  paidOn: string;
}): Promise<RecordOutcome> {
  try {
    return await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "Invoice" WHERE "id" = ${input.invoiceId} FOR UPDATE
      `;
      if (locked.length === 0) return "ignored";
      const existing = await tx.invoicePayment.findUnique({
        where: { stripePaymentIntentId: input.paymentIntentId },
        select: { id: true },
      });
      if (existing) return "duplicate";
      const invoice = await tx.invoice.findUnique({
        where: { id: input.invoiceId },
        include: { payments: { select: { amountMinor: true } } },
      });
      if (!invoice) return "ignored";
      if (invoice.currency.toUpperCase() !== input.currency.toUpperCase()) return "ignored";
      if (invoice.status === "void" || invoice.status === "draft") return "ignored";
      if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) return "ignored";
      const already = invoice.payments.reduce((sum, payment) => sum + payment.amountMinor, 0);
      const due = invoice.totalMinor - already;
      if (input.amountMinor > due) return "conflict";
      await tx.invoicePayment.create({
        data: {
          invoiceId: invoice.id,
          amountMinor: input.amountMinor,
          paidOn: dateColumn(input.paidOn),
          method: "stripe",
          note: null,
          stripePaymentIntentId: input.paymentIntentId,
          recordedById: null,
        },
      });
      const nextPaid = already + input.amountMinor;
      const toStatus = statusForPayments(invoice.totalMinor, nextPaid);
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidMinor: nextPaid, status: toStatus },
      });
      const reason = `Paid via Stripe ${formatMoney(input.amountMinor, invoice.currency)} on ${input.paidOn}. Reference ${input.paymentIntentId}.`;
      await tx.invoiceStatusEvent.create({
        data: {
          invoiceId: invoice.id,
          actorId: invoice.createdById,
          fromStatus: invoice.status,
          toStatus,
          reason: reason.length > 500 ? `${reason.slice(0, 499)}…` : reason,
        },
      });
      return "applied";
    });
  } catch (error) {
    if (isUniqueViolation(error)) return "duplicate";
    throw error;
  }
}

function shouldRecord(event: Stripe.Event, session: Stripe.Checkout.Session) {
  if (session.mode && session.mode !== "payment") return false;
  if (event.type === "checkout.session.async_payment_succeeded") return true;
  return event.type === "checkout.session.completed" && session.payment_status === "paid";
}

export async function applyStripeEvent(event: Stripe.Event): Promise<RecordOutcome | "received"> {
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
    return "received";
  }
  const session = event.data.object as Stripe.Checkout.Session;
  if (!shouldRecord(event, session)) return "received";
  const invoiceId = invoiceIdFromSession(session);
  const reference = paymentIntentId(session);
  const currency = session.currency?.trim() ?? "";
  if (!invoiceId || !reference || !currency || session.amount_total === null) return "received";
  const amountMinor = fromStripeMinorUnits(session.amount_total, currency);
  if (amountMinor === null || amountMinor <= 0) return "conflict";
  const created = typeof event.created === "number" ? new Date(event.created * 1000) : new Date();
  const paidOn = todayInTimeZone(await getWorkspaceTimeZone(), created);
  return recordStripeCharge({
    invoiceId,
    paymentIntentId: reference,
    amountMinor,
    currency,
    paidOn,
  });
}

export function verifyStripeWebhook(payload: string, signature: string | null) {
  const secret = readStripeWebhookSecret();
  if (!secret) {
    const error = new Error("Stripe is not configured.");
    error.name = "StripeNotConfigured";
    throw error;
  }
  if (!signature) {
    const error = new Error("Missing Stripe signature.");
    error.name = "StripeSignatureVerificationError";
    throw error;
  }
  return Stripe.webhooks.constructEvent(payload, signature, secret);
}

function webhookJson(body: unknown, status: number) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** Verifies the raw body, then records a paid Checkout session. Other events are ignored. */
export async function handleStripeWebhook(request: Request) {
  if (!stripePaymentsConfigured()) {
    return webhookJson({ error: "Stripe is not configured." }, 503);
  }
  const payload = await request.text();
  const signature = request.headers.get("stripe-signature");
  let event: Stripe.Event;
  try {
    event = verifyStripeWebhook(payload, signature);
  } catch {
    return webhookJson({ error: "Invalid signature." }, 400);
  }
  try {
    const outcome = await applyStripeEvent(event);
    if (outcome === "conflict") return webhookJson({ error: "Payment could not be recorded." }, 500);
    return webhookJson({ received: true }, 200);
  } catch {
    return webhookJson({ error: "Payment could not be recorded." }, 500);
  }
}
