import { describe, expect, it } from "vitest";

import {
  calculateDiscount,
  calculateRefund,
  calculateSale,
  calculateTenders,
} from "~/modules/sales/calculator";

describe("sales calculator", () => {
  it("calculates exclusive tax", () => {
    const result = calculateSale({
      items: [
        {
          qty: "1",
          unitPrice: "100000",
          tax: { rate: "11", isInclusive: false },
        },
      ],
    });

    expect(result.subtotal.toString()).toBe("100000");
    expect(result.taxTotal.toString()).toBe("11000");
    expect(result.total.toString()).toBe("111000");
  });

  it("extracts inclusive tax without double counting", () => {
    const result = calculateSale({
      items: [
        {
          qty: "1",
          unitPrice: "111000",
          tax: { rate: "11", isInclusive: true },
        },
      ],
    });

    expect(result.taxTotal.toString()).toBe("11000");
    expect(result.taxableAmount.toString()).toBe("100000");
    expect(result.total.toString()).toBe("111000");
  });

  it("applies item and sale discounts before tax", () => {
    const result = calculateSale({
      items: [
        {
          qty: "1",
          unitPrice: "10000",
          discount: { type: "AMOUNT", value: "1000" },
          tax: { rate: "10", isInclusive: false },
        },
        { qty: "1", unitPrice: "20000" },
      ],
      saleDiscount: { type: "PERCENT", value: "10" },
    });

    expect(result.itemDiscountTotal.toString()).toBe("1000");
    expect(result.saleDiscountTotal.toString()).toBe("2900");
    expect(result.discountTotal.toString()).toBe("3900");
    expect(result.items[0]?.saleDiscountShare.toString()).toBe("900");
    expect(result.items[1]?.saleDiscountShare.toString()).toBe("2000");
    expect(result.items[0]?.taxAmount.toString()).toBe("810");
    expect(result.taxTotal.toString()).toBe("810");
    expect(result.total.toString()).toBe("26910");
  });

  it("caps discounts at the base amount", () => {
    expect(
      calculateDiscount("10000", { type: "AMOUNT", value: "50000" }).toString(),
    ).toBe("10000");
    expect(
      calculateDiscount("10000", { type: "PERCENT", value: "150" }).toString(),
    ).toBe("10000");
  });

  it("calculates split payment with cash change", () => {
    const result = calculateTenders({
      total: "100000",
      tenders: [
        { type: "CASH", amount: "50000", tenderedAmount: "100000" },
        { type: "NON_CASH", amount: "50000" },
      ],
    });

    expect(result.status).toBe("PAID");
    expect(result.paidTotal.toString()).toBe("100000");
    expect(result.changeTotal.toString()).toBe("50000");
    expect(result.payments[0]?.changeAmount.toString()).toBe("50000");
  });

  it("marks credit sales as PARTIAL or UNPAID", () => {
    const partial = calculateTenders({
      total: "100000",
      tenders: [
        { type: "CASH", amount: "40000" },
        { type: "CREDIT", amount: "60000" },
      ],
    });
    expect(partial.status).toBe("PARTIAL");
    expect(partial.creditTotal.toString()).toBe("60000");

    const unpaid = calculateTenders({
      total: "100000",
      tenders: [{ type: "CREDIT", amount: "100000" }],
    });
    expect(unpaid.status).toBe("UNPAID");
    expect(unpaid.paidTotal.toString()).toBe("0");
  });

  it("rejects non-cash overpayment and underpayment", () => {
    expect(() =>
      calculateTenders({
        total: "100000",
        tenders: [{ type: "NON_CASH", amount: "120000" }],
      }),
    ).toThrow();
    expect(() =>
      calculateTenders({
        total: "100000",
        tenders: [{ type: "CASH", amount: "50000" }],
      }),
    ).toThrow();
  });

  it("prorates partial refunds", () => {
    const result = calculateRefund([
      {
        qty: "3",
        refundQty: "1",
        lineTotal: "33333",
        taxTotal: "3303",
      },
    ]);

    expect(result.items[0]?.amount.toString()).toBe("11111");
    expect(result.taxTotal.toString()).toBe("1101");
    expect(result.total.toString()).toBe("11111");
    expect(result.subtotal.toString()).toBe("10010");
  });
});
