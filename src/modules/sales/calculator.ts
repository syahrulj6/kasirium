import { Prisma } from "~/generated/prisma/client";

const D = Prisma.Decimal;

export type DecimalValue = Prisma.Decimal | string | number;

export type DiscountType = "PERCENT" | "AMOUNT";

export type DiscountInput = {
  type: DiscountType;
  value: DecimalValue;
};

export type TaxInput = {
  rate: DecimalValue;
  isInclusive: boolean;
};

export type SaleItemInput = {
  qty: DecimalValue;
  unitPrice: DecimalValue;
  discount?: DiscountInput;
  tax?: TaxInput;
};

export type CalculatedSaleItem = {
  qty: Prisma.Decimal;
  unitPrice: Prisma.Decimal;
  subtotal: Prisma.Decimal;
  itemDiscountAmount: Prisma.Decimal;
  saleDiscountShare: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
};

export type SaleCalculation = {
  items: CalculatedSaleItem[];
  subtotal: Prisma.Decimal;
  itemDiscountTotal: Prisma.Decimal;
  saleDiscountTotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  taxableAmount: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  total: Prisma.Decimal;
};

export function toDecimal(value: DecimalValue): Prisma.Decimal {
  return new D(value);
}

export function roundMoney(value: DecimalValue): Prisma.Decimal {
  return new D(value).toDecimalPlaces(2, D.ROUND_HALF_UP);
}

export function calculateDiscount(
  base: DecimalValue,
  discount: DiscountInput,
): Prisma.Decimal {
  const baseAmount = toDecimal(base);
  if (baseAmount.lte(0)) return new D(0);
  const value = toDecimal(discount.value);
  if (value.lt(0)) {
    throw new Error("Nilai diskon tidak boleh negatif");
  }

  const raw =
    discount.type === "PERCENT"
      ? baseAmount.times(value).dividedBy(100)
      : value;
  const rounded = roundMoney(raw);
  return rounded.gt(baseAmount) ? roundMoney(baseAmount) : rounded;
}

export function calculateSale(input: {
  items: SaleItemInput[];
  saleDiscount?: DiscountInput;
}): SaleCalculation {
  if (input.items.length === 0) {
    throw new Error("Keranjang penjualan kosong");
  }

  const baseItems = input.items.map((item) => {
    const qty = toDecimal(item.qty);
    const unitPrice = toDecimal(item.unitPrice);
    if (qty.lte(0)) {
      throw new Error("Qty item harus lebih dari 0");
    }
    if (unitPrice.lt(0)) {
      throw new Error("Harga item tidak boleh negatif");
    }

    const subtotal = roundMoney(unitPrice.times(qty));
    const itemDiscountAmount = item.discount
      ? calculateDiscount(subtotal, item.discount)
      : new D(0);

    return {
      qty,
      unitPrice,
      subtotal,
      itemDiscountAmount,
      netBeforeSale: subtotal.minus(itemDiscountAmount),
      tax: item.tax,
    };
  });

  const totalNet = baseItems.reduce(
    (sum, item) => sum.plus(item.netBeforeSale),
    new D(0),
  );
  const saleDiscountTotal = input.saleDiscount
    ? calculateDiscount(totalNet, input.saleDiscount)
    : new D(0);

  let allocatedSaleDiscount = new D(0);

  const items: CalculatedSaleItem[] = baseItems.map((item, index) => {
    let saleDiscountShare = new D(0);

    if (saleDiscountTotal.gt(0) && totalNet.gt(0)) {
      const isLast = index === baseItems.length - 1;
      saleDiscountShare = isLast
        ? saleDiscountTotal.minus(allocatedSaleDiscount)
        : roundMoney(
            saleDiscountTotal.times(item.netBeforeSale).dividedBy(totalNet),
          );
      allocatedSaleDiscount = allocatedSaleDiscount.plus(saleDiscountShare);
    }

    const netAfterDiscount = item.netBeforeSale.minus(saleDiscountShare);
    let taxAmount = new D(0);
    let taxableAmount = netAfterDiscount;
    let lineTotal = netAfterDiscount;

    if (item.tax && netAfterDiscount.gt(0)) {
      const rate = toDecimal(item.tax.rate);
      if (rate.lt(0)) {
        throw new Error("Tarif pajak tidak valid");
      }
      if (rate.gt(0)) {
        if (item.tax.isInclusive) {
          taxAmount = roundMoney(
            netAfterDiscount.times(rate).dividedBy(rate.plus(100)),
          );
          taxableAmount = roundMoney(netAfterDiscount.minus(taxAmount));
          lineTotal = netAfterDiscount;
        } else {
          taxAmount = roundMoney(netAfterDiscount.times(rate).dividedBy(100));
          taxableAmount = netAfterDiscount;
          lineTotal = roundMoney(netAfterDiscount.plus(taxAmount));
        }
      }
    }

    return {
      qty: item.qty,
      unitPrice: item.unitPrice,
      subtotal: item.subtotal,
      itemDiscountAmount: item.itemDiscountAmount,
      saleDiscountShare,
      taxableAmount: roundMoney(taxableAmount),
      taxAmount: roundMoney(taxAmount),
      lineTotal: roundMoney(lineTotal),
    };
  });

  const sum = (getter: (item: CalculatedSaleItem) => Prisma.Decimal) =>
    items.reduce((total, item) => total.plus(getter(item)), new D(0));

  const subtotal = roundMoney(sum((item) => item.subtotal));
  const itemDiscountTotal = roundMoney(sum((item) => item.itemDiscountAmount));
  const discountTotal = roundMoney(itemDiscountTotal.plus(saleDiscountTotal));

  return {
    items,
    subtotal,
    itemDiscountTotal,
    saleDiscountTotal: roundMoney(saleDiscountTotal),
    discountTotal,
    taxableAmount: roundMoney(sum((item) => item.taxableAmount)),
    taxTotal: roundMoney(sum((item) => item.taxAmount)),
    total: roundMoney(sum((item) => item.lineTotal)),
  };
}

export type TenderType = "CASH" | "NON_CASH" | "CREDIT" | "OTHER";

export type TenderInput = {
  type: TenderType;
  amount: DecimalValue;
  tenderedAmount?: DecimalValue;
};

export type CalculatedTender = {
  type: TenderType;
  appliedAmount: Prisma.Decimal;
  tenderedAmount: Prisma.Decimal | null;
  changeAmount: Prisma.Decimal;
};

export type TenderCalculation = {
  payments: CalculatedTender[];
  paidTotal: Prisma.Decimal;
  creditTotal: Prisma.Decimal;
  changeTotal: Prisma.Decimal;
  status: "PAID" | "PARTIAL" | "UNPAID";
};

export function calculateTenders(input: {
  total: DecimalValue;
  tenders: TenderInput[];
}): TenderCalculation {
  const total = roundMoney(input.total);
  let remaining = total;
  let paidTotal = new D(0);
  let creditTotal = new D(0);
  let changeTotal = new D(0);
  const payments: CalculatedTender[] = [];

  for (const tender of input.tenders) {
    const amount = toDecimal(tender.amount);
    if (amount.lt(0)) {
      throw new Error("Nominal pembayaran tidak boleh negatif");
    }

    if (tender.type === "CASH") {
      const tendered =
        tender.tenderedAmount !== undefined
          ? toDecimal(tender.tenderedAmount)
          : amount;
      if (tendered.lt(amount)) {
        throw new Error("Uang tunai yang diterima kurang dari nominal");
      }
      const appliedAmount = amount.gt(remaining) ? remaining : amount;
      const changeAmount = roundMoney(tendered.minus(appliedAmount));
      remaining = remaining.minus(appliedAmount);
      paidTotal = paidTotal.plus(appliedAmount);
      changeTotal = changeTotal.plus(changeAmount);
      payments.push({
        type: tender.type,
        appliedAmount: roundMoney(appliedAmount),
        tenderedAmount: roundMoney(tendered),
        changeAmount,
      });
      continue;
    }

    if (amount.gt(remaining)) {
      throw new Error("Nominal pembayaran melebihi sisa tagihan");
    }

    remaining = remaining.minus(amount);
    if (tender.type === "CREDIT") {
      creditTotal = creditTotal.plus(amount);
    } else {
      paidTotal = paidTotal.plus(amount);
    }

    payments.push({
      type: tender.type,
      appliedAmount: roundMoney(amount),
      tenderedAmount: null,
      changeAmount: new D(0),
    });
  }

  if (remaining.gt(0)) {
    throw new Error("Total pembayaran kurang dari total tagihan");
  }

  const status: TenderCalculation["status"] =
    total.lte(0) || paidTotal.gte(total)
      ? "PAID"
      : paidTotal.gt(0)
        ? "PARTIAL"
        : "UNPAID";

  return {
    payments,
    paidTotal: roundMoney(paidTotal),
    creditTotal: roundMoney(creditTotal),
    changeTotal: roundMoney(changeTotal),
    status,
  };
}

export type RefundItemInput = {
  qty: DecimalValue;
  refundQty: DecimalValue;
  lineTotal: DecimalValue;
  taxTotal: DecimalValue;
};

export type CalculatedRefundItem = {
  qty: Prisma.Decimal;
  amount: Prisma.Decimal;
  taxAmount: Prisma.Decimal;
};

export function calculateRefund(items: RefundItemInput[]): {
  items: CalculatedRefundItem[];
  subtotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  total: Prisma.Decimal;
} {
  if (items.length === 0) {
    throw new Error("Item refund kosong");
  }

  const calculated = items.map((item) => {
    const qty = toDecimal(item.qty);
    const refundQty = toDecimal(item.refundQty);
    if (qty.lte(0)) {
      throw new Error("Qty item penjualan tidak valid");
    }
    if (refundQty.lte(0)) {
      throw new Error("Qty refund harus lebih dari 0");
    }
    if (refundQty.gt(qty)) {
      throw new Error("Qty refund melebihi qty terjual");
    }

    const amount = roundMoney(
      toDecimal(item.lineTotal).times(refundQty).dividedBy(qty),
    );
    const taxAmount = roundMoney(
      toDecimal(item.taxTotal).times(refundQty).dividedBy(qty),
    );

    return { qty, amount, taxAmount };
  });

  const sum = (getter: (item: CalculatedRefundItem) => Prisma.Decimal) =>
    calculated.reduce((total, item) => total.plus(getter(item)), new D(0));

  const taxTotal = roundMoney(sum((item) => item.taxAmount));
  const total = roundMoney(sum((item) => item.amount));

  return {
    items: calculated,
    subtotal: roundMoney(total.minus(taxTotal)),
    taxTotal,
    total,
  };
}
