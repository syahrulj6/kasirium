import "dotenv/config";

import { describe, expect, it } from "vitest";

import { loadMembershipsForUser } from "~/server/auth/memberships";
import { db } from "~/server/db";
import { appRouter } from "~/server/trpc/root";
import type { TRPCContext } from "~/server/trpc/context";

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
  const user = await createTestUser("ops");
  const bootstrap = appRouter.createCaller(
    await buildCallerContextByUserId(user.id),
  );
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const onboarding = await bootstrap.merchant.onboarding({
    name: `Ops Test ${suffix}`,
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
  options?: { stock?: string; minStock?: string; trackStock?: boolean },
) {
  const product = await caller.catalog.createProduct({
    merchantId,
    name: `Produk ${suffix}`,
    sku: `SKU-${suffix}`,
    price: "10000",
    costPrice: "5000",
    unit: "pcs",
    minStock: options?.minStock ?? "0",
    trackStock: options?.trackStock ?? true,
    isSellable: true,
    isActive: true,
    initialStock: options?.stock,
    initialOutletId: outletId,
  });
  return product.id;
}

describe("phase 6 operations", () => {
  it("creates suppliers and purchase orders, receives partial/full, and updates stock", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;

    const supplier = await caller.purchase.createSupplier({
      merchantId,
      name: `Supplier ${suffix}`,
      phone: "0812345",
    });
    const productId = await createProduct(caller, merchantId, outletId, suffix);

    const purchase = await caller.purchase.create({
      merchantId,
      outletId,
      supplierId: supplier.id,
      items: [{ productId, qtyOrdered: "5", unitCost: "8000" }],
    });
    expect(purchase.status).toBe("ORDERED");
    expect(purchase.purchaseNo).toMatch(/^PO\/MAIN\/\d{8}\/\d{4}$/);
    expect(purchase.total).toBe("40000");

    const purchaseItemId = purchase.items[0]!.id;

    const partial = await caller.purchase.receive({
      merchantId,
      purchaseId: purchase.id,
      items: [{ purchaseItemId, qtyReceived: "2" }],
    });
    expect(partial.status).toBe("PARTIAL");

    let balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("2");

    const full = await caller.purchase.receive({
      merchantId,
      purchaseId: purchase.id,
      items: [{ purchaseItemId, qtyReceived: "3" }],
    });
    expect(full.status).toBe("RECEIVED");

    balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("5");

    const movements = await db.stockMovement.findMany({
      where: { referenceType: "PURCHASE", referenceId: purchase.id },
    });
    expect(movements.every((m) => m.type === "PURCHASE_IN")).toBe(true);
    expect(movements.reduce((sum, m) => sum + Number(m.qty), 0)).toBe(5);

    const product = await db.product.findUniqueOrThrow({
      where: { id: productId },
    });
    expect(product.costPrice.toString()).toBe("8000");

    await expect(
      caller.purchase.cancel({ merchantId, purchaseId: purchase.id }),
    ).rejects.toThrow(/sudah diterima/);

    const second = await caller.purchase.create({
      merchantId,
      outletId,
      items: [{ productId, qtyOrdered: "1", unitCost: "8000" }],
    });
    const canceled = await caller.purchase.cancel({
      merchantId,
      purchaseId: second.id,
    });
    expect(canceled.id).toBe(second.id);
    const refreshed = await db.purchase.findUniqueOrThrow({
      where: { id: second.id },
    });
    expect(refreshed.status).toBe("CANCELED");
  });

  it("moves stock between outlets with transfer send/receive and ledger", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    await upgradeToGrowth(merchantId);

    const outlet2 = await caller.merchant.createOutlet({
      merchantId,
      code: "SECOND",
      name: "Outlet Kedua",
    });
    const productId = await createProduct(
      caller,
      merchantId,
      outletId,
      suffix,
      { stock: "10" },
    );

    const transfer = await caller.transfer.create({
      merchantId,
      fromOutletId: outletId,
      toOutletId: outlet2.id,
      items: [{ productId, qty: "4" }],
    });
    expect(transfer.transferNo).toMatch(/^TR\/MAIN-SECOND\/\d{8}\/\d{4}$/);

    const itemId = (
      await caller.transfer.get({ merchantId, transferId: transfer.id })
    ).items[0]!.id;

    await caller.transfer.send({ merchantId, transferId: transfer.id });

    let source = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(source.qtyOnHand.toString()).toBe("6");

    const partial = await caller.transfer.receive({
      merchantId,
      transferId: transfer.id,
      items: [{ transferItemId: itemId, qtyReceived: "3" }],
    });
    expect(partial.status).toBe("PARTIAL");

    const full = await caller.transfer.receive({
      merchantId,
      transferId: transfer.id,
      items: [{ transferItemId: itemId, qtyReceived: "1" }],
    });
    expect(full.status).toBe("RECEIVED");

    const dest = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId: outlet2.id, productId } },
    });
    expect(dest.qtyOnHand.toString()).toBe("4");

    source = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(source.qtyOnHand.toString()).toBe("6");

    const movements = await db.stockMovement.findMany({
      where: { referenceType: "STOCK_TRANSFER", referenceId: transfer.id },
    });
    expect(movements.filter((m) => m.type === "TRANSFER_OUT")).toHaveLength(1);
    expect(movements.filter((m) => m.type === "TRANSFER_IN")).toHaveLength(2);

    const draft = await caller.transfer.create({
      merchantId,
      fromOutletId: outletId,
      toOutletId: outlet2.id,
      items: [{ productId, qty: "1" }],
    });
    await caller.transfer.cancel({ merchantId, transferId: draft.id });
    const canceled = await db.stockTransfer.findUniqueOrThrow({
      where: { id: draft.id },
    });
    expect(canceled.status).toBe("CANCELED");
  });

  it("completes stock opname, adjusts balances, and rejects if stock changed", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    const productId = await createProduct(
      caller,
      merchantId,
      outletId,
      suffix,
      { stock: "10" },
    );

    const opname = await caller.opname.create({
      merchantId,
      outletId,
    });
    const detail = await caller.opname.get({
      merchantId,
      opnameId: opname.id,
    });
    const itemId = detail.items[0]!.id;

    await caller.opname.updateItems({
      merchantId,
      opnameId: opname.id,
      items: [{ itemId, countedQty: "7" }],
    });
    const completed = await caller.opname.complete({
      merchantId,
      opnameId: opname.id,
    });
    expect(completed.adjustedItems).toBe(1);

    const balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("7");

    const movement = await db.stockMovement.findFirstOrThrow({
      where: { referenceType: "STOCK_OPNAME", referenceId: opname.id },
    });
    expect(movement.type).toBe("ADJUSTMENT_OUT");
    expect(movement.qty.toString()).toBe("-3");

    const second = await caller.opname.create({ merchantId, outletId });
    const secondDetail = await caller.opname.get({
      merchantId,
      opnameId: second.id,
    });
    const secondItemId = secondDetail.items[0]!.id;
    await caller.inventory.adjust({
      merchantId,
      outletId,
      productId,
      type: "ADJUSTMENT_IN",
      qty: "1",
      reason: "Stok berubah setelah snapshot",
    });
    await caller.opname.updateItems({
      merchantId,
      opnameId: second.id,
      items: [{ itemId: secondItemId, countedQty: "8" }],
    });
    await expect(
      caller.opname.complete({ merchantId, opnameId: second.id }),
    ).rejects.toThrow(/berubah sejak opname/);
  });

  it("creates low stock notifications and marks them read", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    const productId = await createProduct(
      caller,
      merchantId,
      outletId,
      suffix,
      { stock: "5", minStock: "3" },
    );

    await caller.inventory.adjust({
      merchantId,
      outletId,
      productId,
      type: "ADJUSTMENT_OUT",
      qty: "3",
      reason: "Kurangi stok",
    });

    const list = await caller.notification.list({ merchantId });
    expect(list.unreadCount).toBeGreaterThanOrEqual(1);
    expect(list.items.some((item) => item.type === "LOW_STOCK")).toBe(true);

    await caller.notification.markAllRead({ merchantId });
    const after = await caller.notification.list({ merchantId });
    expect(after.unreadCount).toBe(0);

    const created = await db.supplier.count({ where: { merchantId } });
    expect(created).toBe(0);
  });
});
