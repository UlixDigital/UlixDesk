-- Stripe Checkout payments.
-- stripePaymentIntentId is unique so a replayed webhook cannot record the
-- same PaymentIntent twice. recordedById is null when Stripe recorded the row.
-- This file does not contain bank account numbers or Stripe secrets.

ALTER TABLE "InvoicePayment" DROP CONSTRAINT "InvoicePayment_method_known";

ALTER TABLE "InvoicePayment"
  ADD CONSTRAINT "InvoicePayment_method_known" CHECK (
    "method" IS NULL
    OR "method" IN ('bank_transfer', 'card', 'cash', 'check', 'other', 'stripe')
  );

ALTER TABLE "InvoicePayment" ADD COLUMN "stripePaymentIntentId" TEXT;

CREATE UNIQUE INDEX "InvoicePayment_stripePaymentIntentId_key" ON "InvoicePayment"("stripePaymentIntentId");

ALTER TABLE "InvoicePayment" ALTER COLUMN "recordedById" DROP NOT NULL;
