import "dotenv/config";

import { describe, expect, it } from "vitest";

import { loadMembershipsForUser } from "~/server/auth/memberships";
import { db } from "~/server/db";
import { appRouter } from "~/server/trpc/root";
import type { TRPCContext } from "~/server/trpc/context";

async function buildCallerContext(email: string) {
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const memberships = await loadMembershipsForUser(user.id);
  const now = new Date();
  const session = {
    session: {
      id: `test-session-${user.id}`,
      token: `test-token-${user.id}`,
      userId: user.id,
      expiresAt: new Date(now.getTime() + 60_000),
      createdAt: now,
      updatedAt: now,
      ipAddress: null,
      userAgent: null,
    },
    user,
  };

  return {
    db,
    headers: new Headers(),
    session,
    user,
    memberships,
  } as unknown as TRPCContext;
}

async function setupMerchant() {
  const bootstrapCaller = appRouter.createCaller(
    await buildCallerContext("admin@local.test"),
  );
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const onboarding = await bootstrapCaller.merchant.onboarding({
    name: `POS Test ${suffix}`,
    timezone: "Asia/Jakarta",
    requireShift: true,
    outletName: "Outlet Kasir",
    outletCode: "MAIN",
  });
  const caller = appRouter.createCaller(
    await buildCallerContext("admin@local.test"),
  );
  const methods = await caller.catalog.listPaymentMethods({
    merchantId: onboarding.merchantId,
  });
  const cash = methods.find((method) => method.code === "CASH");
  const debt = methods.find((method) => method.code === "DEBT");
  if (!cash || !debt) throw new Error("Payment methods missing");

  return {
    caller,
    merchantId: onboarding.merchantId,
    outletId: onboarding.outletId,
    cashMethodId: cash.id,
    debtMethodId: debt.id,
    suffix,
  };
}

async function createProduct(
  caller: Awaited<ReturnType<typeof setupMerchant>>["caller"],
  merchantId: string,
  outletId: string,
  suffix: string,
  options?: { price?: string; stock?: string },
) {
  const product = await caller.catalog.createProduct({
    merchantId,
    name: `Produk ${suffix}`,
    sku: `SKU-${suffix}`,
    price: options?.price ?? "10000",
    costPrice: "5000",
    unit: "pcs",
    minStock: "0",
    trackStock: true,
    isSellable: true,
    isActive: true,
    initialStock: options?.stock ?? "10",
    initialOutletId: outletId,
  });
  return product.id;
}

describe("phase 3 shift, sales, refund, debt, reports", () => {
  it("opens and closes a shift with expected cash from sales", async () => {
    const setup = await setupMerchant();
    const { caller, merchantId, outletId, cashMethodId, suffix } = setup;
    const productId = await createProduct(caller, merchantId, outletId, suffix);

    await caller.shift.open({
      merchantId,
      outletId,
      openingCash: "100000",
    });

    const current = await caller.shift.current({ merchantId, outletId });
    expect(current?.status).toBe("OPEN");

    const sale = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "2" }],
      tenders: [
        {
          paymentMethodId: cashMethodId,
          amount: "20000",
          tenderedAmount: "25000",
        },
      ],
    });
    expect(sale.status).toBe("PAID");
    expect(sale.changeTotal).toBe("5000");
    expect(sale.receiptNo).toMatch(/^INV\/MAIN\/\d{8}\/\d{4}$/);

    const balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("8");

    const closed = await caller.shift.close({
      merchantId,
      shiftId: current!.id,
      actualCash: "115000",
    });
    expect(closed.status).toBe("CLOSED");
    expect(closed.expectedCash).toBe("120000");
    expect(closed.cashDifference).toBe("-5000");
  });

  it("is idempotent on checkout and rolls back insufficient stock", async () => {
    const setup = await setupMerchant();
    const { caller, merchantId, outletId, cashMethodId, suffix } = setup;
    const productId = await createProduct(
      caller,
      merchantId,
      outletId,
      suffix,
      { stock: "3" },
    );

    await caller.shift.open({ merchantId, outletId, openingCash: "0" });

    const key = `idem-${suffix}`;
    const sale = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "1" }],
      tenders: [{ paymentMethodId: cashMethodId, amount: "10000" }],
      idempotencyKey: key,
    });
    const duplicate = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "1" }],
      tenders: [{ paymentMethodId: cashMethodId, amount: "10000" }],
      idempotencyKey: key,
    });
    expect(duplicate.id).toBe(sale.id);

    await expect(
      caller.sales.create({
        merchantId,
        outletId,
        items: [{ productId, qty: "5" }],
        tenders: [{ paymentMethodId: cashMethodId, amount: "50000" }],
      }),
    ).rejects.toThrow();

    const balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("2");
  });

  it("handles credit sales, credit limits, and debt payments", async () => {
    const setup = await setupMerchant();
    const { caller, merchantId, outletId, cashMethodId, debtMethodId, suffix } =
      setup;
    const productId = await createProduct(caller, merchantId, outletId, suffix);
    await caller.shift.open({ merchantId, outletId, openingCash: "0" });

    const customer = await caller.customer.create({
      merchantId,
      name: `Pelanggan ${suffix}`,
      creditLimit: "50000",
    });

    await expect(
      caller.sales.create({
        merchantId,
        outletId,
        customerId: customer.id,
        items: [{ productId, qty: "6" }],
        tenders: [{ paymentMethodId: debtMethodId, amount: "60000" }],
      }),
    ).rejects.toThrow();

    const sale = await caller.sales.create({
      merchantId,
      outletId,
      customerId: customer.id,
      items: [{ productId, qty: "4" }],
      tenders: [
        { paymentMethodId: cashMethodId, amount: "15000" },
        { paymentMethodId: debtMethodId, amount: "25000" },
      ],
    });
    expect(sale.status).toBe("PARTIAL");
    expect(sale.debt?.remainingAmount).toBe("25000");

    const debtId = sale.debt!.id;
    await expect(
      caller.debt.pay({
        merchantId,
        outletId,
        debtId,
        amount: "30000",
        paymentMethodId: cashMethodId,
      }),
    ).rejects.toThrow();

    const payment = await caller.debt.pay({
      merchantId,
      outletId,
      debtId,
      amount: "10000",
      paymentMethodId: cashMethodId,
    });
    expect(payment.status).toBe("PARTIAL");
    expect(payment.remainingAmount).toBe("15000");
  });

  it("voids a sale and restores stock and cash", async () => {
    const setup = await setupMerchant();
    const { caller, merchantId, outletId, cashMethodId, suffix } = setup;
    const productId = await createProduct(caller, merchantId, outletId, suffix);
    await caller.shift.open({ merchantId, outletId, openingCash: "50000" });

    const sale = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "2" }],
      tenders: [{ paymentMethodId: cashMethodId, amount: "20000" }],
    });
    await caller.sales.void({
      merchantId,
      saleId: sale.id,
      reason: "Salah input",
    });

    const detail = await caller.sales.get({
      merchantId,
      saleId: sale.id,
    });
    expect(detail.status).toBe("VOID");
    expect(detail.payments.every((p) => p.status === "VOIDED")).toBe(true);

    const balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("10");

    const current = await caller.shift.current({ merchantId, outletId });
    expect(current?.expectedCash).toBe("50000");
  });

  it("refunds partially and fully with stock restoration", async () => {
    const setup = await setupMerchant();
    const { caller, merchantId, outletId, cashMethodId, suffix } = setup;
    const productId = await createProduct(caller, merchantId, outletId, suffix);
    await caller.shift.open({ merchantId, outletId, openingCash: "0" });

    const sale = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "2" }],
      tenders: [{ paymentMethodId: cashMethodId, amount: "20000" }],
    });
    const saleItem = sale.items[0]!;

    const partial = await caller.sales.refund({
      merchantId,
      outletId,
      saleId: sale.id,
      items: [{ saleItemId: saleItem.id, qty: "1" }],
      reason: "Retur sebagian",
      restock: true,
      paymentMethodId: cashMethodId,
    });
    expect(partial.type).toBe("PARTIAL");
    expect(partial.total).toBe("10000");

    const afterPartial = await caller.sales.get({
      merchantId,
      saleId: sale.id,
    });
    expect(afterPartial.status).toBe("PARTIALLY_REFUNDED");

    const full = await caller.sales.refund({
      merchantId,
      outletId,
      saleId: sale.id,
      items: [{ saleItemId: saleItem.id, qty: "1" }],
      reason: "Retur sisa",
      restock: true,
      paymentMethodId: cashMethodId,
    });
    expect(full.type).toBe("FULL");

    const afterFull = await caller.sales.get({
      merchantId,
      saleId: sale.id,
    });
    expect(afterFull.status).toBe("REFUNDED");

    const balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("10");
  });

  it("reports exclude voided sales and subtract refunds", async () => {
    const setup = await setupMerchant();
    const { caller, merchantId, outletId, cashMethodId, suffix } = setup;
    const productId = await createProduct(caller, merchantId, outletId, suffix);
    await caller.shift.open({ merchantId, outletId, openingCash: "0" });

    const sale = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "2" }],
      tenders: [{ paymentMethodId: cashMethodId, amount: "20000" }],
    });
    const saleItem = sale.items[0]!;
    await caller.sales.refund({
      merchantId,
      outletId,
      saleId: sale.id,
      items: [{ saleItemId: saleItem.id, qty: "1" }],
      reason: "Retur",
      restock: true,
      paymentMethodId: cashMethodId,
    });

    const voidSale = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "1" }],
      tenders: [{ paymentMethodId: cashMethodId, amount: "10000" }],
    });
    await caller.sales.void({
      merchantId,
      saleId: voidSale.id,
      reason: "Void test",
    });

    const summary = await caller.reporting.summary({ merchantId });
    expect(summary.transactionCount).toBe(1);
    expect(summary.grossTotal).toBe("20000");
    expect(summary.refundTotal).toBe("10000");
    expect(summary.netRevenue).toBe("10000");
  });
});
