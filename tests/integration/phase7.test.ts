import "dotenv/config";

import { describe, expect, it } from "vitest";

import { loadMembershipsForUser } from "~/server/auth/memberships";
import { db } from "~/server/db";
import { appRouter } from "~/server/trpc/root";
import type { TRPCContext } from "~/server/trpc/context";
import { handleBillingWebhook } from "~/modules/billing/webhook";

async function buildCallerContextByUserId(userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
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

async function createTestUser(prefix: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return db.user.create({
    data: {
      name: `Test ${prefix}`,
      email: `${prefix}-${suffix}@local.test`,
      emailVerified: true,
      isActive: true,
    },
  });
}

async function getAdminCaller() {
  const admin = await db.user.findUniqueOrThrow({
    where: { email: "admin@local.test" },
  });
  return appRouter.createCaller(await buildCallerContextByUserId(admin.id));
}

async function setupOwner() {
  const user = await createTestUser("phase7");
  const bootstrap = appRouter.createCaller(
    await buildCallerContextByUserId(user.id),
  );
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const onboarding = await bootstrap.merchant.onboarding({
    name: `Phase7 Test ${suffix}`,
    timezone: "Asia/Jakarta",
    requireShift: false,
    outletName: "Outlet Utama",
    outletCode: "MAIN",
  });
  const caller = appRouter.createCaller(
    await buildCallerContextByUserId(user.id),
  );
  return {
    user,
    caller,
    merchantId: onboarding.merchantId,
    outletId: onboarding.outletId,
    suffix,
  };
}

async function upgradeToGrowth(merchantId: string) {
  const adminCaller = await getAdminCaller();
  const plans = await adminCaller.billing.getPlans();
  const growth = plans.find((plan) => plan.code === "GROWTH");
  if (!growth) throw new Error("GROWTH plan missing");
  await adminCaller.billing.admin.changePlan({
    merchantId,
    planId: growth.id,
    status: "ACTIVE",
    billingCycle: "MONTHLY",
  });
}

async function createProduct(
  caller: Awaited<ReturnType<typeof setupOwner>>["caller"],
  merchantId: string,
  outletId: string,
  suffix: string,
  options?: {
    price?: string;
    costPrice?: string;
    stock?: string;
    minStock?: string;
  },
) {
  const product = await caller.catalog.createProduct({
    merchantId,
    name: `Produk ${suffix}`,
    sku: `SKU-${suffix}`,
    price: options?.price ?? "10000",
    costPrice: options?.costPrice ?? "5000",
    unit: "pcs",
    minStock: options?.minStock ?? "0",
    trackStock: true,
    isSellable: true,
    isActive: true,
    initialStock: options?.stock,
    initialOutletId: outletId,
  });
  return product.id;
}

describe("phase 7 gateway, reports, csv, purchase return", () => {
  it("matches Midtrans webhook events to pending payments and handles failures", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, suffix } = setup;
    const adminCaller = await getAdminCaller();
    const plans = await adminCaller.billing.getPlans();
    const pro = plans.find((plan) => plan.code === "PRO");
    expect(pro).toBeDefined();
    if (!pro) return;

    const invoice = await caller.billing.createInvoice({
      merchantId,
      planId: pro.id,
      billingCycle: "MONTHLY",
    });

    await db.billingPayment.create({
      data: {
        invoiceId: invoice.invoiceId,
        merchantId,
        provider: "MIDTRANS",
        providerPaymentId: `snap-${suffix}`,
        amount: invoice.total,
        status: "PENDING",
        method: "SNAP",
      },
    });

    const paidEvent = {
      eventId: `midtrans-paid-${suffix}`,
      type: "payment.paid" as const,
      providerPaymentId: `txn-${suffix}`,
      invoiceNo: invoice.invoiceNo,
      amount: invoice.total,
      paidAt: new Date(),
      raw: { event: "paid" },
    };
    const first = await handleBillingWebhook({
      provider: "MIDTRANS",
      event: paidEvent,
    });
    expect(first).toEqual({ duplicate: false, processed: true });

    const payments = await db.billingPayment.findMany({
      where: { invoiceId: invoice.invoiceId },
    });
    expect(payments).toHaveLength(1);
    expect(payments[0]?.status).toBe("PAID");
    expect(payments[0]?.providerPaymentId).toBe(`txn-${suffix}`);

    const paidInvoice = await db.billingInvoice.findUniqueOrThrow({
      where: { id: invoice.invoiceId },
    });
    expect(paidInvoice.status).toBe("PAID");

    const duplicate = await handleBillingWebhook({
      provider: "MIDTRANS",
      event: paidEvent,
    });
    expect(duplicate).toEqual({ duplicate: true, processed: true });

    const failedInvoice = await caller.billing.createInvoice({
      merchantId,
      planId: pro.id,
      billingCycle: "MONTHLY",
    });
    await db.billingPayment.create({
      data: {
        invoiceId: failedInvoice.invoiceId,
        merchantId,
        provider: "MIDTRANS",
        providerPaymentId: `snap2-${suffix}`,
        amount: failedInvoice.total,
        status: "PENDING",
        method: "SNAP",
      },
    });
    await handleBillingWebhook({
      provider: "MIDTRANS",
      event: {
        eventId: `midtrans-failed-${suffix}`,
        type: "payment.failed",
        providerPaymentId: `txn-fail-${suffix}`,
        invoiceNo: failedInvoice.invoiceNo,
        amount: failedInvoice.total,
        raw: { event: "failed" },
      },
    });
    const failedPayment = await db.billingPayment.findFirstOrThrow({
      where: { invoiceId: failedInvoice.invoiceId },
    });
    expect(failedPayment.status).toBe("FAILED");
    const stillOpen = await db.billingInvoice.findUniqueOrThrow({
      where: { id: failedInvoice.invoiceId },
    });
    expect(stillOpen.status).toBe("OPEN");
  });

  it("computes profit, stock valuation, and debt aging reports with CSV export", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    await upgradeToGrowth(merchantId);

    const productId = await createProduct(
      caller,
      merchantId,
      outletId,
      suffix,
      { price: "10000", costPrice: "5000", stock: "5", minStock: "3" },
    );
    const methods = await caller.catalog.listPaymentMethods({ merchantId });
    const cash = methods.find((m) => m.code === "CASH");
    const debtMethod = methods.find((m) => m.code === "DEBT");
    expect(cash).toBeDefined();
    expect(debtMethod).toBeDefined();
    if (!cash || !debtMethod) return;
    await caller.shift.open({ merchantId, outletId, openingCash: "0" });

    await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "2" }],
      tenders: [{ paymentMethodId: cash.id, amount: "20000" }],
    });

    const customer = await caller.customer.create({
      merchantId,
      name: `Pelanggan ${suffix}`,
      creditLimit: "100000",
    });
    await caller.sales.create({
      merchantId,
      outletId,
      customerId: customer.id,
      items: [{ productId, qty: "1" }],
      tenders: [{ paymentMethodId: debtMethod.id, amount: "10000" }],
    });

    const profit = await caller.reporting.profit({ merchantId });
    expect(profit.netRevenue).toBe("30000");
    expect(profit.cogs).toBe("15000");
    expect(profit.grossProfit).toBe("15000");
    expect(profit.marginPercent).toBe("50");

    const valuation = await caller.reporting.stockValuation({ merchantId });
    expect(valuation.totalValue).toBe("10000");
    expect(valuation.lowStockCount).toBe(1);

    const aging = await caller.reporting.debtAging({ merchantId });
    expect(aging.totalOutstanding).toBe("10000");
    const bucket0 = aging.buckets.find((bucket) => bucket.label === "0-30");
    expect(bucket0?.count).toBe(1);
    expect(bucket0?.total).toBe("10000");

    const profitCsv = await caller.reporting.exportCsv({
      merchantId,
      type: "profit",
    });
    expect(profitCsv.content).toContain("grossProfit");
    const stockCsv = await caller.reporting.exportCsv({
      merchantId,
      type: "stock_valuation",
    });
    expect(stockCsv.content).toContain("value");
    const agingCsv = await caller.reporting.exportCsv({
      merchantId,
      type: "debt_aging",
    });
    expect(agingCsv.content).toContain("bucket");
  });

  it("imports and exports products CSV with validation", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;

    const csv = [
      "sku,barcode,name,description,category,tax,unit,price,costPrice,trackStock,isSellable,isActive,minStock",
      `CSV-A-${suffix},,Produk A ${suffix},Deskripsi,Snack,,pcs,12000,6000,true,true,true,2`,
      `CSV-B-${suffix},123456,Produk B ${suffix},,Snack,,pcs,8000,4000,true,true,true,0`,
    ].join("\n");

    const result = await caller.catalog.importProducts({
      merchantId,
      csvText: csv,
    });
    expect(result).toEqual({ created: 2, updated: 0, errors: [] });

    const productA = await db.product.findFirstOrThrow({
      where: { merchantId, sku: `CSV-A-${suffix}` },
      include: { category: true, stockBalances: true },
    });
    expect(productA.category?.name).toBe("Snack");
    expect(productA.price.toString()).toBe("12000");
    expect(
      productA.stockBalances.some((balance) => balance.outletId === outletId),
    ).toBe(true);

    const updateCsv = [
      "sku,name,price,costPrice,trackStock,isSellable,isActive,minStock,category,tax",
      `CSV-A-${suffix},Produk A Update,15000,6000,true,true,true,2,Snack,`,
      `CSV-C-${suffix},Produk C,5000,2000,true,true,true,0,Snack,Pajak Tidak Ada`,
    ].join("\n");
    const invalid = await caller.catalog.importProducts({
      merchantId,
      csvText: updateCsv,
    });
    expect(invalid.created).toBe(0);
    expect(invalid.updated).toBe(0);
    expect(invalid.errors.some((error) => error.row === 3)).toBe(true);
    const unchanged = await db.product.findUniqueOrThrow({
      where: { id: productA.id },
    });
    expect(unchanged.name).toBe(`Produk A ${suffix}`);

    const validUpdate = [
      "sku,name,price,costPrice,trackStock,isSellable,isActive,minStock,category,tax",
      `CSV-A-${suffix},Produk A Update,15000,6000,true,true,true,2,Snack,`,
    ].join("\n");
    const updated = await caller.catalog.importProducts({
      merchantId,
      csvText: validUpdate,
    });
    expect(updated).toEqual({ created: 0, updated: 1, errors: [] });

    const exported = await caller.catalog.exportProducts({ merchantId });
    expect(exported.filename).toBe("produk.csv");
    expect(exported.content).toContain(`CSV-A-${suffix}`);
    expect(exported.content).toContain("15000");
  });

  it("returns readable POS validation errors and preview matches checkout", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;

    const tax = await caller.catalog.createTax({
      merchantId,
      name: `PPN ${suffix}`,
      rate: "10",
      isInclusive: false,
      isDefault: false,
    });
    const product = await caller.catalog.createProduct({
      merchantId,
      name: `Produk Pajak ${suffix}`,
      sku: `SKU-TAX-${suffix}`,
      price: "10000",
      costPrice: "5000",
      unit: "pcs",
      minStock: "0",
      trackStock: true,
      isSellable: true,
      isActive: true,
      taxId: tax.id,
      initialStock: "5",
      initialOutletId: outletId,
    });
    const methods = await caller.catalog.listPaymentMethods({ merchantId });
    const qris = methods.find((method) => method.code === "QRIS");
    expect(qris).toBeDefined();
    if (!qris) return;
    await caller.shift.open({ merchantId, outletId, openingCash: "0" });

    const preview = await caller.sales.preview({
      merchantId,
      outletId,
      items: [{ productId: product.id, qty: "2" }],
    });
    expect(preview.subtotal).toBe("20000");
    expect(preview.taxTotal).toBe("2000");
    expect(preview.total).toBe("22000");

    await expect(
      caller.sales.create({
        merchantId,
        outletId,
        items: [{ productId: product.id, qty: "2" }],
        tenders: [],
      }),
    ).rejects.toThrow(/Pilih metode pembayaran/);

    await expect(
      caller.sales.create({
        merchantId,
        outletId,
        items: [{ productId: product.id, qty: "2" }],
        tenders: [{ paymentMethodId: qris.id, amount: "0" }],
      }),
    ).rejects.toThrow(/Nominal pembayaran harus lebih dari 0/);

    await expect(
      caller.sales.create({
        merchantId,
        outletId,
        items: [{ productId: product.id, qty: "2" }],
        tenders: [{ paymentMethodId: qris.id, amount: "10000" }],
      }),
    ).rejects.toThrow(/Total pembayaran kurang/);

    await expect(
      caller.sales.create({
        merchantId,
        outletId,
        items: [{ productId: product.id, qty: "2" }],
        tenders: [{ paymentMethodId: qris.id, amount: "30000" }],
      }),
    ).rejects.toThrow(/melebihi sisa tagihan/);

    const sale = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId: product.id, qty: "2" }],
      tenders: [{ paymentMethodId: qris.id, amount: "22000" }],
    });
    expect(sale.total).toBe("22000");
    expect(sale.status).toBe("PAID");
  });

  it("handles purchase return with stock validation", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    const productId = await createProduct(
      caller,
      merchantId,
      outletId,
      suffix,
      { stock: "0" },
    );

    const purchase = await caller.purchase.create({
      merchantId,
      outletId,
      items: [{ productId, qtyOrdered: "5", unitCost: "8000" }],
    });
    const itemId = purchase.items[0]!.id;
    await caller.purchase.receive({
      merchantId,
      purchaseId: purchase.id,
      items: [{ purchaseItemId: itemId, qtyReceived: "5" }],
    });

    await caller.purchase.return({
      merchantId,
      purchaseId: purchase.id,
      items: [
        {
          purchaseItemId: itemId,
          qty: "2",
          reason: "Barang rusak",
        },
      ],
    });

    let balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("3");

    const returnedItem = await db.purchaseItem.findUniqueOrThrow({
      where: { id: itemId },
    });
    expect(returnedItem.qtyReturned.toString()).toBe("2");

    const movement = await db.stockMovement.findFirstOrThrow({
      where: { referenceType: "PURCHASE_RETURN", referenceId: purchase.id },
    });
    expect(movement.type).toBe("PURCHASE_RETURN");
    expect(movement.qty.toString()).toBe("-2");

    await expect(
      caller.purchase.return({
        merchantId,
        purchaseId: purchase.id,
        items: [
          {
            purchaseItemId: itemId,
            qty: "4",
            reason: "Melebihi sisa",
          },
        ],
      }),
    ).rejects.toThrow(/Qty retur tidak valid/);

    await caller.purchase.return({
      merchantId,
      purchaseId: purchase.id,
      items: [
        {
          purchaseItemId: itemId,
          qty: "3",
          reason: "Sisa retur",
        },
      ],
    });
    balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("0");
  });
});
