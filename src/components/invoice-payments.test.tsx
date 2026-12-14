/** @vitest-environment happy-dom */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { PaymentHistory } from "@/components/invoice-payments";
import { invoiceCopy } from "@/lib/invoice-copy";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const payments = [
  {
    id: "pay-stripe",
    amountLabel: "USD 40.00",
    amountValue: "40.00",
    paidOn: "2026-10-01",
    paidOnLabel: "Wed, Oct 1, 2026",
    method: "stripe",
    note: null,
    reference: "pi_test_keep",
    recordedBy: "Stripe",
  },
  {
    id: "pay-cash",
    amountLabel: "USD 20.00",
    amountValue: "20.00",
    paidOn: "2026-10-02",
    paidOnLabel: "Thu, Oct 2, 2026",
    method: "cash",
    note: null,
    reference: null,
    recordedBy: "Owner",
  },
];

describe("payment history", () => {
  it("hides delete on a Stripe row and keeps it on a manual row", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    const root: Root = createRoot(container);
    await act(async () => {
      root.render(createElement(PaymentHistory, { invoiceId: "inv-1", currency: "USD", payments }));
    });

    const rows = [...container.querySelectorAll("article")];
    expect(rows).toHaveLength(2);
    const stripe = rows[0]!;
    const manual = rows[1]!;
    expect(stripe.textContent).toContain(invoiceCopy.refundInStripe);
    expect(stripe.textContent).toContain("Paid via Stripe");
    expect(stripe.querySelector("button")).toBeNull();
    expect(manual.textContent).not.toContain(invoiceCopy.refundInStripe);
    expect(manual.textContent).toContain(invoiceCopy.paymentDelete);

    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
