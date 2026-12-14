import Stripe from "stripe";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as stripeWebhook } from "@/app/api/stripe/webhook/route";
import { GET as payInvoice } from "@/app/v/[token]/pay/route";
import { prisma } from "@/lib/db";
import { paymentMethodLabel } from "@/lib/invoice-balance";
import { dateColumn } from "@/lib/invoice-form";
import { generateViewToken, hashViewToken, sealViewToken } from "@/lib/invoice-view-token";
import { resetTestDatabase } from "@/lib/reset-test-db";
import {
  invoiceCheckoutParams,
  setStripeCheckoutForTests,
  stripeCardWalletsEnabled,
  stripePayAvailable,
  STRIPE_API_VERSION,
  type InvoiceCheckoutParams,
} from "@/lib/stripe";
import { createTestUser } from "@/lib/test-actor";
import { todayInTimeZone } from "@/lib/time-zone";

const STRIPE_KEY = "sk_test_placeholder";
const WEBHOOK_SECRET = "whsec_test_placeholder";
const ORIGIN = "https://pay.example";

beforeEach(async () => {
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.STRIPE_CARD_WALLETS;
  await resetTestDatabase();
});

afterEach(() => {
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  delete process.env.STRIPE_CARD_WALLETS;
  delete process.env.ULIXDESK_PUBLIC_ORIGIN;
  setStripeCheckoutForTests(null);
});

afterAll(async () => {
  await prisma.$disconnect();
});

function enableStripe() {
  process.env.STRIPE_SECRET_KEY = STRIPE_KEY;
  process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;
  process.env.ULIXDESK_PUBLIC_ORIGIN = ORIGIN;
}

async function invoiceWithLink(input?: {
  status?: string;
  currency?: string;
  totalMinor?: number;
  number?: string;
  clientName?: string;
  paidMinor?: number;
}) {
  const number = input?.number ?? "LE3001";
  const owner = await createTestUser("owner", `stripe-${number}@ulix.test`);
  const currency = input?.currency ?? "USD";
  const client = await prisma.client.create({
    data: { name: input?.clientName ?? "Northwind", currency },
  });
  const token = generateViewToken();
  const sealed = sealViewToken(token);
  const totalMinor = input?.totalMinor ?? 10_000;
  const invoice = await prisma.invoice.create({
    data: {
      number,
      clientId: client.id,
      status: input?.status ?? "open",
      currency,
      issueDate: dateColumn("2026-09-01"),
      dueDate: dateColumn("2026-09-15"),
      periodStart: dateColumn("2026-09-01"),
      periodEnd: dateColumn("2026-09-07"),
      grouping: "period",
      notes: "",
      bankDetails: "Beneficiary Name: Ulix Digital",
      subtotalMinor: totalMinor,
      discountMinor: 0,
      taxMinor: 0,
      totalMinor,
      paidMinor: input?.paidMinor ?? 0,
      createdById: owner.id,
      issuedAt: input?.status === "draft" ? null : new Date("2026-09-01T00:00:00.000Z"),
      viewTokenHash: hashViewToken(token),
      viewTokenCipher: sealed.cipher,
      viewTokenNonce: sealed.nonce,
      lines: {
        create: {
          position: 0,
          kind: "custom",
          title: "September work",
          quantitySeconds: 3600,
          unitPriceMinor: totalMinor,
          amountMinor: totalMinor,
        },
      },
    },
  });
  return { owner, invoice, token };
}

function payRequest(token: string) {
  return new Request(`http://127.0.0.1:3000/v/${encodeURIComponent(token)}/pay?amount=1&currency=eur`, {
    method: "GET",
  });
}

describe("Pay invoice availability", () => {
  it("stays off unless both secrets are set and a balance is due", () => {
    expect(stripePayAvailable({ status: "open", dueMinor: 100 })).toBe(false);
    process.env.STRIPE_SECRET_KEY = STRIPE_KEY;
    expect(stripePayAvailable({ status: "open", dueMinor: 100 })).toBe(false);
    enableStripe();
    expect(stripePayAvailable({ status: "open", dueMinor: 100 })).toBe(true);
    expect(stripePayAvailable({ status: "partially_paid", dueMinor: 50 })).toBe(true);
    expect(stripePayAvailable({ status: "paid", dueMinor: 100 })).toBe(false);
    expect(stripePayAvailable({ status: "void", dueMinor: 100 })).toBe(false);
    expect(stripePayAvailable({ status: "draft", dueMinor: 100 })).toBe(false);
    expect(stripePayAvailable({ status: "open", dueMinor: 0 })).toBe(false);
    expect(paymentMethodLabel("stripe")).toBe("Paid via Stripe");
  });

  it("builds card-only Checkout params from the stored balance, including zero-decimal currency", () => {
    const usd = invoiceCheckoutParams({
      invoiceId: "inv_usd",
      number: "LE3001",
      clientName: "Northwind",
      currency: "USD",
      dueMinor: 7_500,
      successUrl: "https://pay.example/v/token?paid=1",
      cancelUrl: "https://pay.example/v/token?canceled=1",
    });
    expect(STRIPE_API_VERSION).toBe("2026-08-26.dahlia");
    expect(stripeCardWalletsEnabled()).toBe(true);
    expect(usd).toMatchObject({
      mode: "payment",
      payment_method_types: ["card"],
      adaptive_pricing: { enabled: false },
      wallet_options: {
        link: { display: "never" },
        apple_pay: { display: "auto" },
        google_pay: { display: "auto" },
      },
      metadata: { invoiceId: "inv_usd" },
      payment_intent_data: { metadata: { invoiceId: "inv_usd" } },
      success_url: "https://pay.example/v/token?paid=1",
      cancel_url: "https://pay.example/v/token?canceled=1",
    });
    expect(usd).not.toHaveProperty("allowed_payment_method_types");
    expect(usd).not.toHaveProperty("payment_method_configuration");
    expect(usd?.line_items[0]?.price_data).toMatchObject({
      currency: "usd",
      unit_amount: 7_500,
      product_data: { name: "Invoice LE3001 — Northwind" },
    });
    expect(usd?.payment_intent_data).not.toHaveProperty("application_fee_amount");

    const jpy = invoiceCheckoutParams({
      invoiceId: "inv_jpy",
      number: "LE3002",
      clientName: "Kobe Studio",
      currency: "JPY",
      dueMinor: 5_000,
      successUrl: "https://pay.example/v/jpy?paid=1",
      cancelUrl: "https://pay.example/v/jpy?canceled=1",
    });
    expect(jpy?.line_items[0]?.price_data.unit_amount).toBe(5_000);
    expect(jpy?.line_items[0]?.price_data.currency).toBe("jpy");
    expect(jpy?.line_items[0]?.price_data.unit_amount).not.toBe(500_000);
    expect(jpy?.payment_method_types).toEqual(["card"]);
    expect(jpy?.adaptive_pricing.enabled).toBe(false);
  });

  it("hides Apple Pay and Google Pay when STRIPE_CARD_WALLETS is false", () => {
    process.env.STRIPE_CARD_WALLETS = "false";
    expect(stripeCardWalletsEnabled()).toBe(false);
    const hidden = invoiceCheckoutParams({
      invoiceId: "inv_wallets",
      number: "LE3003",
      clientName: "Northwind",
      currency: "USD",
      dueMinor: 1_000,
      successUrl: "https://pay.example/v/token?paid=1",
      cancelUrl: "https://pay.example/v/token?canceled=1",
    });
    expect(hidden?.wallet_options).toEqual({
      link: { display: "never" },
      apple_pay: { display: "never" },
      google_pay: { display: "never" },
    });
    expect(hidden?.payment_method_types).toEqual(["card"]);
    expect(hidden).not.toHaveProperty("payment_method_configuration");
  });
});

describe("Pay invoice route", () => {
  it("creates a Checkout Session from the database balance and ignores the query string", async () => {
    enableStripe();
    const calls: InvoiceCheckoutParams[] = [];
    setStripeCheckoutForTests(async (params) => {
      calls.push(params);
      return { id: "cs_test_session", url: "https://checkout.stripe.test/c/pay/cs_test_session" };
    });
    const { owner, invoice, token } = await invoiceWithLink({ clientName: "Northwind" });
    await prisma.invoicePayment.create({
      data: {
        invoiceId: invoice.id,
        amountMinor: 2_500,
        paidOn: dateColumn("2026-10-01"),
        method: "bank_transfer",
        recordedById: owner.id,
      },
    });
    const response = await payInvoice(payRequest(token), { params: Promise.resolve({ token }) });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe("https://checkout.stripe.test/c/pay/cs_test_session");
    expect(calls).toHaveLength(1);
    const params = calls[0];
    expect(params?.line_items[0]?.price_data.unit_amount).toBe(7_500);
    expect(params?.line_items[0]?.price_data.currency).toBe("usd");
    expect(params?.line_items[0]?.price_data.product_data.name).toBe("Invoice LE3001 — Northwind");
    expect(params?.metadata.invoiceId).toBe(invoice.id);
    expect(params?.payment_intent_data.metadata.invoiceId).toBe(invoice.id);
    expect(params?.mode).toBe("payment");
    expect(params?.payment_method_types).toEqual(["card"]);
    expect(params?.adaptive_pricing).toEqual({ enabled: false });
    expect(params?.wallet_options).toEqual({
      link: { display: "never" },
      apple_pay: { display: "auto" },
      google_pay: { display: "auto" },
    });
    expect(params).not.toHaveProperty("allowed_payment_method_types");
    expect(params).not.toHaveProperty("payment_method_configuration");
    expect(params?.success_url).toBe(`${ORIGIN}/v/${encodeURIComponent(token)}?paid=1`);
    expect(params?.cancel_url).toBe(`${ORIGIN}/v/${encodeURIComponent(token)}?canceled=1`);
    expect(params?.payment_intent_data).not.toHaveProperty("application_fee_amount");
    expect(JSON.stringify(params)).not.toContain("eur");
    expect(JSON.stringify(params)).not.toContain('"unit_amount":1');
  });

  it("charges a zero-decimal currency as major units", async () => {
    enableStripe();
    const calls: InvoiceCheckoutParams[] = [];
    setStripeCheckoutForTests(async (params) => {
      calls.push(params);
      return { id: "cs_test_jpy", url: "https://checkout.stripe.test/c/pay/cs_test_jpy" };
    });
    const { token } = await invoiceWithLink({
      number: "LE3002",
      currency: "JPY",
      totalMinor: 5_000,
      clientName: "Kobe Studio",
    });
    const response = await payInvoice(payRequest(token), { params: Promise.resolve({ token }) });
    expect(response.status).toBe(303);
    expect(calls[0]?.line_items[0]?.price_data).toMatchObject({ currency: "jpy", unit_amount: 5_000 });
  });

  it("answers 404 when Stripe is unset, the link is bad, or nothing is due", async () => {
    const calls: InvoiceCheckoutParams[] = [];
    setStripeCheckoutForTests(async (params) => {
      calls.push(params);
      return { id: "cs_unused", url: "https://checkout.stripe.test/c/pay/cs_unused" };
    });
    const open = await invoiceWithLink();
    const unset = await payInvoice(payRequest(open.token), { params: Promise.resolve({ token: open.token }) });
    expect(unset.status).toBe(404);

    enableStripe();
    const missing = await payInvoice(payRequest("not-a-token"), { params: Promise.resolve({ token: "not-a-token" }) });
    expect(missing.status).toBe(404);
    const unknown = generateViewToken();
    const unknownResponse = await payInvoice(payRequest(unknown), { params: Promise.resolve({ token: unknown }) });
    expect(unknownResponse.status).toBe(404);

    const paid = await invoiceWithLink({ number: "LE3003", status: "paid", paidMinor: 10_000 });
    const voided = await invoiceWithLink({ number: "LE3004", status: "void" });
    const zero = await invoiceWithLink({ number: "LE3005", totalMinor: 0 });
    const draft = await invoiceWithLink({ number: "LE3006", status: "draft" });
    for (const token of [paid.token, voided.token, zero.token, draft.token]) {
      const response = await payInvoice(payRequest(token), { params: Promise.resolve({ token }) });
      expect(response.status).toBe(404);
    }
    expect(calls).toHaveLength(0);
  });
});

function checkoutEvent(input: {
  id: string;
  type: string;
  invoiceId: string;
  paymentIntentId: string;
  amountTotal: number;
  currency: string;
  paymentStatus?: string;
  created: number;
}) {
  return {
    id: input.id,
    object: "event",
    type: input.type,
    created: input.created,
    livemode: false,
    api_version: "2026-11-18.endive",
    data: {
      object: {
        id: `cs_${input.id}`,
        object: "checkout.session",
        mode: "payment",
        payment_status: input.paymentStatus ?? "paid",
        amount_total: input.amountTotal,
        currency: input.currency,
        metadata: { invoiceId: input.invoiceId },
        payment_intent: input.paymentIntentId,
      },
    },
  };
}

function signedRequest(event: unknown, signature?: string) {
  const payload = JSON.stringify(event);
  const header =
    signature ??
    Stripe.webhooks.generateTestHeaderString({
      payload,
      secret: WEBHOOK_SECRET,
    });
  return new Request("http://127.0.0.1:3000/api/stripe/webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(signature === "" ? {} : { "stripe-signature": header }),
    },
    body: payload,
  });
}

describe("Stripe webhook", () => {
  it("rejects a missing or invalid signature and stays unavailable when unset", async () => {
    const { invoice } = await invoiceWithLink();
    const event = checkoutEvent({
      id: "evt_bad",
      type: "checkout.session.completed",
      invoiceId: invoice.id,
      paymentIntentId: "pi_test_bad",
      amountTotal: 10_000,
      currency: "usd",
      created: Math.floor(Date.now() / 1000),
    });
    const unset = await stripeWebhook(signedRequest(event));
    expect(unset.status).toBe(503);

    enableStripe();
    const missing = await stripeWebhook(signedRequest(event, ""));
    expect(missing.status).toBe(400);
    const bad = await stripeWebhook(signedRequest(event, "t=1,v1=deadbeef"));
    expect(bad.status).toBe(400);
    expect(await prisma.invoicePayment.count()).toBe(0);
  });

  it("records a partial payment as open and a full payment as paid", async () => {
    enableStripe();
    const created = Math.floor(Date.now() / 1000);
    const partialInvoice = await invoiceWithLink({ number: "LE3101" });
    const partial = checkoutEvent({
      id: "evt_partial",
      type: "checkout.session.completed",
      invoiceId: partialInvoice.invoice.id,
      paymentIntentId: "pi_test_partial",
      amountTotal: 4_000,
      currency: "usd",
      created,
    });
    const partialResponse = await stripeWebhook(signedRequest(partial));
    expect(partialResponse.status).toBe(200);
    const partialStored = await prisma.invoice.findUniqueOrThrow({
      where: { id: partialInvoice.invoice.id },
      include: { payments: true },
    });
    expect(partialStored.status).toBe("open");
    expect(partialStored.paidMinor).toBe(4_000);
    expect(partialStored.payments).toHaveLength(1);
    expect(partialStored.payments[0]).toMatchObject({
      method: "stripe",
      amountMinor: 4_000,
      stripePaymentIntentId: "pi_test_partial",
      recordedById: null,
    });
    const paidOnRows = await prisma.$queryRaw<Array<{ paid_on: string }>>`
      SELECT to_char("paidOn", 'YYYY-MM-DD') AS paid_on
      FROM "InvoicePayment"
      WHERE "id" = ${partialStored.payments[0]?.id ?? ""}
    `;
    expect(paidOnRows[0]?.paid_on).toBe(todayInTimeZone("Asia/Colombo", new Date(created * 1000)));

    const fullInvoice = await invoiceWithLink({ number: "LE3102", currency: "JPY", totalMinor: 5_000 });
    const full = checkoutEvent({
      id: "evt_full",
      type: "checkout.session.async_payment_succeeded",
      invoiceId: fullInvoice.invoice.id,
      paymentIntentId: "pi_test_full",
      amountTotal: 5_000,
      currency: "jpy",
      created,
    });
    expect((await stripeWebhook(signedRequest(full))).status).toBe(200);
    const fullStored = await prisma.invoice.findUniqueOrThrow({
      where: { id: fullInvoice.invoice.id },
      include: { payments: true, statusEvents: true },
    });
    expect(fullStored.status).toBe("paid");
    expect(fullStored.paidMinor).toBe(5_000);
    expect(fullStored.payments[0]?.method).toBe("stripe");
    expect(fullStored.statusEvents[0]?.reason).toContain("Paid via Stripe");
    expect(fullStored.statusEvents[0]?.reason).toContain("pi_test_full");
  });

  it("ignores unpaid completions and unrelated events", async () => {
    enableStripe();
    const { invoice } = await invoiceWithLink({ number: "LE3103" });
    const created = Math.floor(Date.now() / 1000);
    const unpaid = checkoutEvent({
      id: "evt_unpaid",
      type: "checkout.session.completed",
      invoiceId: invoice.id,
      paymentIntentId: "pi_test_unpaid",
      amountTotal: 10_000,
      currency: "usd",
      paymentStatus: "unpaid",
      created,
    });
    expect((await stripeWebhook(signedRequest(unpaid))).status).toBe(200);
    const ignored = {
      id: "evt_ignore",
      object: "event",
      type: "customer.created",
      created,
      data: { object: { id: "cus_test", object: "customer" } },
    };
    expect((await stripeWebhook(signedRequest(ignored))).status).toBe(200);
    expect(await prisma.invoicePayment.count()).toBe(0);
    const stored = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    expect(stored.status).toBe("open");
    expect(stored.paidMinor).toBe(0);
  });

  it("treats a duplicate or concurrent delivery as one payment", async () => {
    enableStripe();
    const { invoice } = await invoiceWithLink({ number: "LE3104" });
    const created = Math.floor(Date.now() / 1000);
    const event = checkoutEvent({
      id: "evt_once",
      type: "checkout.session.completed",
      invoiceId: invoice.id,
      paymentIntentId: "pi_test_once",
      amountTotal: 10_000,
      currency: "usd",
      created,
    });
    const replay = checkoutEvent({
      id: "evt_replay",
      type: "checkout.session.completed",
      invoiceId: invoice.id,
      paymentIntentId: "pi_test_once",
      amountTotal: 10_000,
      currency: "usd",
      created,
    });
    const [first, second] = await Promise.all([
      stripeWebhook(signedRequest(event)),
      stripeWebhook(signedRequest(replay)),
    ]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const again = await stripeWebhook(signedRequest(event));
    expect(again.status).toBe(200);
    const stored = await prisma.invoice.findUniqueOrThrow({
      where: { id: invoice.id },
      include: { payments: true },
    });
    expect(stored.payments).toHaveLength(1);
    expect(stored.paidMinor).toBe(10_000);
    expect(stored.status).toBe("paid");
  });
});
