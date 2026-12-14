import { describe, expect, it } from "vitest";
import { fromStripeMinorUnits, stripeChargeExponent, toStripeMinorUnits } from "@/lib/stripe-money";

describe("Stripe minor units", () => {
  it("keeps two-decimal currencies in minor units", () => {
    expect(toStripeMinorUnits(1050, "USD")).toBe(1050);
    expect(fromStripeMinorUnits(1050, "usd")).toBe(1050);
    expect(toStripeMinorUnits(100, "EUR")).toBe(100);
    expect(stripeChargeExponent("USD")).toBe(2);
  });

  it("treats Stripe zero-decimal currencies as zero-decimal", () => {
    for (const currency of ["JPY", "KRW", "VND", "CLP"]) {
      expect(stripeChargeExponent(currency)).toBe(0);
      expect(toStripeMinorUnits(500, currency)).toBe(500);
      expect(toStripeMinorUnits(500, currency)).not.toBe(50_000);
      expect(fromStripeMinorUnits(500, currency.toLowerCase())).toBe(500);
    }
  });

  it("sends ISK and UGX as two-decimal amounts ending in 00", () => {
    expect(toStripeMinorUnits(5, "ISK")).toBe(500);
    expect(fromStripeMinorUnits(500, "ISK")).toBe(5);
    expect(toStripeMinorUnits(5, "UGX")).toBe(500);
    expect(fromStripeMinorUnits(500, "UGX")).toBe(5);
    expect(fromStripeMinorUnits(501, "ISK")).toBeNull();
  });

  it("refuses an unknown currency and a non-integer amount", () => {
    expect(toStripeMinorUnits(100, "XXX")).toBeNull();
    expect(fromStripeMinorUnits(100, "")).toBeNull();
    expect(toStripeMinorUnits(10.5, "USD")).toBeNull();
    expect(toStripeMinorUnits(-1, "JPY")).toBeNull();
  });
});
