import { handleStripeWebhook } from "@/lib/stripe";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Stripe signs the raw body. Do not parse JSON before verification. */
export async function POST(request: Request) {
  return handleStripeWebhook(request);
}
