import "dotenv/config";

import { afterEach, describe, expect, it, vi } from "vitest";

import { loadMembershipsForUser } from "~/server/auth/memberships";
import { db } from "~/server/db";
import { appRouter } from "~/server/trpc/root";
import type { TRPCContext } from "~/server/trpc/context";
import { applyPosMidtransEvent } from "~/modules/sales/service";

afterEach(() => {
  vi.unstubAllGlobals();
});

async function buildCallerContextByUserId(userId: string, sessionId?: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const memberships = await loadMembershipsForUser(user.id);
  const now = new Date();
  const session = {
    session: {
      id: sessionId ?? `test-session-${user.id}`,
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

async function upgradePlan(merchantId: string, planCode: string) {
  const adminCaller = await getAdminCaller();
  const plans = await adminCaller.billing.getPlans();
  const plan = plans.find((item) => item.code === planCode);
  if (!plan) throw new Error(`${planCode} plan missing`);
  await adminCaller.billing.admin.changePlan({
    merchantId,
    planId: plan.id,
    status: "ACTIVE",
    billingCycle: "MONTHLY",
  });
}

async function setupOwner() {
  const user = await createTestUser("phase8");
  const bootstrap = appRouter.createCaller(
    await buildCallerContextByUserId(user.id),
  );
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const onboarding = await bootstrap.merchant.onboarding({
    name: `Phase8 Test ${suffix}`,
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

async function createProduct(
  caller: Awaited<ReturnType<typeof setupOwner>>["caller"],
  merchantId: string,
  outletId: string,
  suffix: string,
  options?: { stock?: string; price?: string },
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
    initialStock: options?.stock ?? "5",
    initialOutletId: outletId,
  });
  return product.id;
}

describe("phase 8 operations & phase 9 midtrans pos", () => {
  it("records cash in/out during shift and reflects in expected cash", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, user } = setup;
    await caller.shift.open({ merchantId, outletId, openingCash: "100000" });
    const current = await caller.shift.current({ merchantId, outletId });
    expect(current?.id).toBeTruthy();

    await caller.shift.cashMovement({
      merchantId,
      shiftId: current!.id,
      type: "CASH_IN",
      amount: "50000",
      reason: "Tambah modal",
    });
    await caller.shift.cashMovement({
      merchantId,
      shiftId: current!.id,
      type: "CASH_OUT",
      amount: "20000",
      reason: "Beli bensin",
    });

    const afterOpen = await caller.shift.current({ merchantId, outletId });
    expect(afterOpen?.expectedCash).toBe("130000");

    const movements = await caller.shift.cashMovements({
      merchantId,
      shiftId: current!.id,
      page: 1,
      pageSize: 50,
    });
    expect(movements.total).toBeGreaterThanOrEqual(3);

    const closed = await caller.shift.close({
      merchantId,
      shiftId: current!.id,
      actualCash: "130000",
    });
    expect(closed.cashDifference).toBe("0");

    await expect(
      caller.shift.cashMovement({
        merchantId,
        shiftId: current!.id,
        type: "CASH_IN",
        amount: "1000",
        reason: "Setelah tutup",
      }),
    ).rejects.toThrow(/Hanya shift aktif/);

    void user;
  });

  it("lists and revokes user sessions", async () => {
    const user = await createTestUser("session");
    const now = new Date();
    const currentSessionId = crypto.randomUUID();
    await db.session.create({
      data: {
        id: currentSessionId,
        token: `current-token-${user.id}-${Date.now()}`,
        userId: user.id,
        expiresAt: new Date(now.getTime() + 60_000),
      },
    });
    const other = await db.session.create({
      data: {
        id: crypto.randomUUID(),
        token: `other-token-${user.id}-${Date.now()}`,
        userId: user.id,
        expiresAt: new Date(now.getTime() + 60_000),
        userAgent: "Mozilla/5.0 Chrome Windows",
      },
    });

    const caller = appRouter.createCaller(
      await buildCallerContextByUserId(user.id, currentSessionId),
    );
    const sessions = await caller.auth.sessions();
    expect(sessions.length).toBe(2);
    expect(sessions.find((item) => item.isCurrent)?.id).toBe(currentSessionId);

    await expect(
      caller.auth.revokeSession({ sessionId: currentSessionId }),
    ).rejects.toThrow(/logout/);
    await caller.auth.revokeSession({ sessionId: other.id });
    const after = await caller.auth.sessions();
    expect(after.length).toBe(1);

    const extra = await db.session.create({
      data: {
        id: crypto.randomUUID(),
        token: `extra-token-${user.id}-${Date.now()}`,
        userId: user.id,
        expiresAt: new Date(now.getTime() + 60_000),
      },
    });
    const revoked = await caller.auth.revokeOtherSessions();
    expect(revoked.revoked).toBe(1);
    expect(await db.session.findUnique({ where: { id: extra.id } })).toBeNull();
  });

  it("manages custom roles with feature gate and views activity/audit", async () => {
    const setup = await setupOwner();
    const { caller, merchantId } = setup;

    await expect(
      caller.staff.createRole({
        merchantId,
        code: "SUPERVISOR",
        name: "Supervisor",
        permissions: ["catalog.read"],
      }),
    ).rejects.toThrow(/plan Pro/);

    await upgradePlan(merchantId, "PRO");

    const permissions = await caller.staff.permissionsCatalog({ merchantId });
    expect(permissions.some((item) => item.code === "sale.create")).toBe(true);

    const role = await caller.staff.createRole({
      merchantId,
      code: "SUPERVISOR",
      name: "Supervisor",
      permissions: ["catalog.read", "report.view"],
    });
    const roles = await caller.staff.listRoles({ merchantId });
    expect(roles.some((item) => item.id === role.id)).toBe(true);

    await caller.staff.updateRole({
      merchantId,
      roleId: role.id,
      name: "Supervisor Toko",
      permissions: ["catalog.read"],
    });

    await expect(
      caller.staff.createRole({
        merchantId,
        code: "SUPERVISOR",
        name: "Duplikat",
        permissions: ["catalog.read"],
      }),
    ).rejects.toThrow(/sudah digunakan/);

    const systemRole = roles.find((item) => item.code === "OWNER");
    expect(systemRole).toBeDefined();
    if (systemRole) {
      await expect(
        caller.staff.deleteRole({ merchantId, roleId: systemRole.id }),
      ).rejects.toThrow(/Role sistem/);
    }

    const activity = await caller.audit.activity({ merchantId });
    expect(activity.total).toBeGreaterThan(0);

    const audit = await caller.audit.logs({ merchantId });
    expect(audit.total).toBeGreaterThan(0);

    await caller.staff.deleteRole({ merchantId, roleId: role.id });
  });

  it("provides scoped receipt data", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    const productId = await createProduct(caller, merchantId, outletId, suffix);
    const methods = await caller.catalog.listPaymentMethods({ merchantId });
    const cash = methods.find((method) => method.code === "CASH");
    if (!cash) throw new Error("cash missing");
    await caller.shift.open({ merchantId, outletId, openingCash: "0" });
    const sale = await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId, qty: "1" }],
      tenders: [{ paymentMethodId: cash.id, amount: "10000" }],
    });

    const receipt = await caller.sales.receipt({ saleId: sale.id });
    expect(receipt.sale.receiptNo).toBe(sale.receiptNo);
    expect(receipt.merchant?.name).toContain("Phase8 Test");
    expect(receipt.outlet?.code).toBe("MAIN");

    const outsider = await createTestUser("outsider");
    const outsiderCaller = appRouter.createCaller(
      await buildCallerContextByUserId(outsider.id),
    );
    await expect(
      outsiderCaller.sales.receipt({ saleId: sale.id }),
    ).rejects.toThrow(/Tidak ada akses/);
  });

  it("runs Midtrans QRIS POS flow: config, QR pending, webhook paid, cancel, expire", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    const productId = await createProduct(
      caller,
      merchantId,
      outletId,
      suffix,
      { stock: "5", price: "10000" },
    );
    await caller.shift.open({ merchantId, outletId, openingCash: "0" });

    const config = await caller.paymentGateway.saveConfig({
      merchantId,
      serverKey: "SB-Mid-server-test-1234567890",
      isProduction: false,
      isActive: true,
    });
    expect(config.configured).toBe(true);
    expect(config.maskedServerKey).not.toContain("1234567890");

    const statusConfig = await caller.paymentGateway.status({ merchantId });
    expect(statusConfig.configured).toBe(true);

    let txnCounter = 0;
    const txnPrefix = `txn-${suffix}`;
    const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const target = String(url);
      if (target.endsWith("/v2/charge")) {
        txnCounter += 1;
        const body = JSON.parse(String(init?.body)) as {
          transaction_details: { order_id: string; gross_amount: number };
        };
        return new Response(
          JSON.stringify({
            status_code: "201",
            transaction_id: `${txnPrefix}-${txnCounter}`,
            transaction_status: "pending",
            order_id: body.transaction_details.order_id,
            gross_amount: `${body.transaction_details.gross_amount}.00`,
            actions: [
              {
                name: "generate-qr-code",
                method: "GET",
                url: `https://api.sandbox.midtrans.com/qr-${txnCounter}.png`,
              },
            ],
          }),
          { status: 201, headers: { "Content-Type": "application/json" } },
        );
      }
      if (target.includes("/status")) {
        return new Response(
          JSON.stringify({
            status_code: "200",
            transaction_status: "pending",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const sale1 = await caller.sales.createMidtransQris({
      merchantId,
      outletId,
      items: [{ productId, qty: "1" }],
    });
    expect(sale1.total).toBe("10000");
    expect(sale1.qrUrl).toContain("qr-1.png");

    let saleRow = await db.sale.findUniqueOrThrow({
      where: { id: sale1.saleId },
      include: { payments: true },
    });
    expect(saleRow.status).toBe("PENDING_PAYMENT");
    expect(saleRow.payments[0]?.status).toBe("PENDING");
    expect(saleRow.payments[0]?.qrUrl).toContain("qr-1.png");

    let balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("4");

    const pendingSummary = await caller.reporting.summary({ merchantId });
    expect(pendingSummary.transactionCount).toBe(0);

    const paymentStatus = await caller.sales.paymentStatus({
      merchantId,
      saleId: sale1.saleId,
    });
    expect(paymentStatus.saleStatus).toBe("PENDING_PAYMENT");

    const paidEvent = {
      eventId: `${txnPrefix}-1:settlement`,
      type: "payment.paid" as const,
      providerPaymentId: `${txnPrefix}-1`,
      providerOrderId: `POS-${sale1.saleId}`,
      amount: "10000.00",
      paidAt: new Date(),
      raw: { transaction_status: "settlement" },
    };
    const result = await applyPosMidtransEvent(paidEvent);
    expect(result).toEqual({ duplicate: false, processed: true });
    const duplicate = await applyPosMidtransEvent(paidEvent);
    expect(duplicate).toEqual({ duplicate: true, processed: true });

    saleRow = await db.sale.findUniqueOrThrow({
      where: { id: sale1.saleId },
      include: { payments: true },
    });
    expect(saleRow.status).toBe("PAID");
    expect(saleRow.payments[0]?.status).toBe("COMPLETED");

    const paidSummary = await caller.reporting.summary({ merchantId });
    expect(paidSummary.transactionCount).toBe(1);
    expect(paidSummary.netRevenue).toBe("10000");

    const sale2 = await caller.sales.createMidtransQris({
      merchantId,
      outletId,
      items: [{ productId, qty: "1" }],
    });
    balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("3");
    await caller.sales.cancelPendingPayment({
      merchantId,
      outletId,
      saleId: sale2.saleId,
    });
    const canceled = await db.sale.findUniqueOrThrow({
      where: { id: sale2.saleId },
      include: { payments: true },
    });
    expect(canceled.status).toBe("VOID");
    expect(canceled.payments[0]?.status).toBe("VOIDED");
    balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("4");

    const sale3 = await caller.sales.createMidtransQris({
      merchantId,
      outletId,
      items: [{ productId, qty: "1" }],
    });
    await db.payment.updateMany({
      where: { saleId: sale3.saleId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const expiredStatus = await caller.sales.paymentStatus({
      merchantId,
      saleId: sale3.saleId,
    });
    expect(expiredStatus.saleStatus).toBe("VOID");
    balance = await db.stockBalance.findUniqueOrThrow({
      where: { outletId_productId: { outletId, productId } },
    });
    expect(balance.qtyOnHand.toString()).toBe("4");
  });

  it("cancels pending billing payment and allows resubmission", async () => {
    const setup = await setupOwner();
    const { caller, merchantId } = setup;
    const adminCaller = await getAdminCaller();
    const plans = await adminCaller.billing.getPlans();
    const growth = plans.find((plan) => plan.code === "GROWTH");
    if (!growth) throw new Error("growth missing");
    const invoice = await caller.billing.createInvoice({
      merchantId,
      planId: growth.id,
      billingCycle: "MONTHLY",
    });
    const payment = await caller.billing.submitManualPayment({
      merchantId,
      invoiceId: invoice.invoiceId,
      referenceNo: "TRF-CANCEL",
    });
    await caller.billing.cancelPendingPayment({
      merchantId,
      paymentId: payment.paymentId,
    });
    const canceled = await db.billingPayment.findUniqueOrThrow({
      where: { id: payment.paymentId },
    });
    expect(canceled.status).toBe("FAILED");
    const retry = await caller.billing.submitManualPayment({
      merchantId,
      invoiceId: invoice.invoiceId,
      referenceNo: "TRF-RETRY",
    });
    expect(retry.status).toBe("PENDING");
  });
});
