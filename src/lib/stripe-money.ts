import { minorDigits } from "@/lib/currencies";

/**
 * Stripe's zero-decimal presentment currencies.
 * The charge amount is the major unit: 500 JPY is amount 500, not 50000.
 * https://docs.stripe.com/currencies#zero-decimal
 *
 * UGX is on that list and also under Stripe's special cases. The special case
 * wins: UGX is still sent as a two-decimal amount ending in 00. See
 * `stripeChargeExponent`.
 */
export const STRIPE_ZERO_DECIMAL_CURRENCIES = [
  "BIF",
  "CLP",
  "DJF",
  "GNF",
  "JPY",
  "KMF",
  "KRW",
  "MGA",
  "PYG",
  "RWF",
  "VND",
  "VUV",
  "XAF",
  "XOF",
  "XPF",
] as const;

const ZERO_DECIMAL = new Set<string>(STRIPE_ZERO_DECIMAL_CURRENCIES);

/**
 * ISK and UGX are whole-unit currencies that Stripe still represents with two
 * decimal places, and those decimals are always 00. 5 ISK is amount 500.
 * UGX is also listed as zero-decimal; this special case is the charge amount
 * Stripe documents.
 */
const TWO_DECIMAL_WHOLE_UNITS = new Set(["ISK", "UGX"]);

function currencyCode(currency: string) {
  const code = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) return null;
  return code;
}

/**
 * Exponent Stripe expects on a charge.
 * Zero-decimal currencies use 0. ISK and UGX use 2. Anything else uses the
 * ISO minor digits UlixDesk already stores, so USD cents stay cents.
 */
export function stripeChargeExponent(currency: string) {
  const code = currencyCode(currency);
  if (!code) return null;
  if (TWO_DECIMAL_WHOLE_UNITS.has(code)) return 2;
  if (ZERO_DECIMAL.has(code)) return 0;
  return minorDigits(code);
}

function scaleUnits(amount: number, fromExp: number, toExp: number) {
  if (!Number.isInteger(amount) || amount < 0 || !Number.isSafeInteger(amount)) return null;
  const diff = toExp - fromExp;
  if (diff === 0) return amount;
  if (diff > 0) {
    const scaled = amount * 10 ** diff;
    if (!Number.isSafeInteger(scaled)) return null;
    return scaled;
  }
  const divisor = 10 ** -diff;
  if (amount % divisor !== 0) return null;
  return amount / divisor;
}

/**
 * Stripe amount for an invoice balance already stored in ISO minor units.
 * JPY 500 stays 500. USD 1050 stays 1050. ISK 5 becomes 500.
 */
export function toStripeMinorUnits(amountMinor: number, currency: string) {
  const code = currencyCode(currency);
  if (!code) return null;
  const iso = minorDigits(code);
  const stripeExp = stripeChargeExponent(code);
  if (iso === null || stripeExp === null) return null;
  return scaleUnits(amountMinor, iso, stripeExp);
}

/** Invoice minor units from a Stripe amount. The inverse of `toStripeMinorUnits`. */
export function fromStripeMinorUnits(stripeAmount: number, currency: string) {
  const code = currencyCode(currency);
  if (!code) return null;
  const iso = minorDigits(code);
  const stripeExp = stripeChargeExponent(code);
  if (iso === null || stripeExp === null) return null;
  return scaleUnits(stripeAmount, stripeExp, iso);
}
