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
  const user = await createTestUser("owner");
  const bootstrapCaller = appRouter.createCaller(
    await buildCallerContextByUserId(user.id),
  );
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const onboarding = await bootstrapCaller.merchant.onboarding({
    name: `Billing Test ${suffix}`,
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

describe("phase 5 billing and entitlement", () => {
  it("enforces free plan limits and report feature gates", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    const adminCaller = await getAdminCaller();

    await expect(
      caller.merchant.createOutlet({
        merchantId,
        code: "SECOND",
        name: "Outlet Kedua",
      }),
    ).rejects.toThrow(/Batas plan/);

    const roles = await caller.staff.listRoles({ merchantId });
    const cashierRole = roles.find((role) => role.code === "CASHIER");
    expect(cashierRole).toBeDefined();
    if (!cashierRole) return;

    const memberOne = await createTestUser("member1");
    const inviteOne = await caller.staff.invite({
      merchantId,
      email: memberOne.email,
      roleId: cashierRole.id,
      outletId,
    });
    const tokenOne = new URL(inviteOne.inviteUrl ?? "").searchParams.get(
      "token",
    );
    const memberOneCaller = appRouter.createCaller(
      await buildCallerContextByUserId(memberOne.id),
    );
    await memberOneCaller.staff.acceptInvitation({ token: tokenOne ?? "" });

    const memberTwo = await createTestUser("member2");
    await expect(
      caller.staff.invite({
        merchantId,
        email: memberTwo.email,
        roleId: cashierRole.id,
        outletId,
      }),
    ).rejects.toThrow(/Batas plan/);

    const product = await caller.catalog.createProduct({
      merchantId,
      name: `Produk ${suffix}`,
      sku: `SKU-${suffix}`,
      price: "10000",
      costPrice: "5000",
      unit: "pcs",
      minStock: "0",
      trackStock: true,
      isSellable: true,
      isActive: true,
    });
    expect(product.id).toBeTruthy();

    const summary = await caller.reporting.summary({ merchantId });
    expect(summary.transactionCount).toBe(0);
    await expect(caller.reporting.byProduct({ merchantId })).rejects.toThrow(
      /memerlukan plan/,
    );
    await expect(
      caller.reporting.exportCsv({ merchantId, type: "products" }),
    ).rejects.toThrow(/memerlukan plan/);

    const plans = await adminCaller.billing.getPlans();
    const growth = plans.find((plan) => plan.code === "GROWTH");
    expect(growth).toBeDefined();
    if (!growth) return;

    await adminCaller.billing.admin.changePlan({
      merchantId,
      planId: growth.id,
      status: "ACTIVE",
      billingCycle: "MONTHLY",
    });

    await expect(caller.reporting.byProduct({ merchantId })).resolves.toEqual(
      [],
    );
    const exported = await caller.reporting.exportCsv({
      merchantId,
      type: "products",
    });
    expect(exported.filename).toBe("laporan-produk.csv");
    expect(exported.content).toContain("productName");
  });

  it("blocks writes past due beyond grace and allows within grace", async () => {
    const setup = await setupOwner();
    const { caller, merchantId } = setup;

    const subscription = await db.subscription.findFirstOrThrow({
      where: { merchantId },
      orderBy: { createdAt: "desc" },
    });

    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await db.subscription.update({
      where: { id: subscription.id },
      data: {
        status: "PAST_DUE",
        pastDueSince: tenDaysAgo,
        currentPeriodEnd: tenDaysAgo,
      },
    });
    await expect(
      caller.merchant.update({ merchantId, name: "Blocked Name" }),
    ).rejects.toThrow(/masa tenggang/);

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await db.subscription.update({
      where: { id: subscription.id },
      data: {
        status: "PAST_DUE",
        pastDueSince: yesterday,
        currentPeriodEnd: yesterday,
      },
    });
    await expect(
      caller.merchant.update({ merchantId, name: "Allowed Grace" }),
    ).resolves.toMatchObject({ id: merchantId });

    await db.subscription.update({
      where: { id: subscription.id },
      data: { status: "EXPIRED" },
    });
    await expect(
      caller.merchant.update({ merchantId, name: "Fallback Free" }),
    ).resolves.toMatchObject({ id: merchantId });
    await expect(
      caller.merchant.createOutlet({
        merchantId,
        code: "THIRD",
        name: "Outlet Ketiga",
      }),
    ).rejects.toThrow(/Batas plan/);
  });

  it("handles manual invoice, admin verify/reject, and period extension", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, suffix } = setup;
    const adminCaller = await getAdminCaller();

    const plans = await adminCaller.billing.getPlans();
    const growth = plans.find((plan) => plan.code === "GROWTH");
    const pro = plans.find((plan) => plan.code === "PRO");
    expect(growth).toBeDefined();
    expect(pro).toBeDefined();
    if (!growth || !pro) return;

    const invoice = await caller.billing.createInvoice({
      merchantId,
      planId: growth.id,
      billingCycle: "MONTHLY",
    });
    expect(invoice.invoiceNo).toMatch(/^INV-BILL\/\d{6}\/\d{4}$/);
    expect(invoice.reused).toBe(false);
    expect(invoice.instructions.accountNumber).toBeDefined();

    const duplicateInvoice = await caller.billing.createInvoice({
      merchantId,
      planId: growth.id,
      billingCycle: "MONTHLY",
    });
    expect(duplicateInvoice.reused).toBe(true);
    expect(duplicateInvoice.invoiceId).toBe(invoice.invoiceId);

    const payment = await caller.billing.submitManualPayment({
      merchantId,
      invoiceId: invoice.invoiceId,
      referenceNo: `TRF-${suffix}`,
      notes: "Transfer bank",
    });
    expect(payment.status).toBe("PENDING");

    await expect(
      caller.billing.submitManualPayment({
        merchantId,
        invoiceId: invoice.invoiceId,
        referenceNo: `TRF2-${suffix}`,
      }),
    ).rejects.toThrow(/menunggu verifikasi/);

    await expect(
      caller.billing.admin.verifyPayment({ paymentId: payment.paymentId }),
    ).rejects.toThrow();

    await adminCaller.billing.admin.verifyPayment({
      paymentId: payment.paymentId,
    });

    const paidInvoice = await db.billingInvoice.findUniqueOrThrow({
      where: { id: invoice.invoiceId },
      include: { subscription: true },
    });
    expect(paidInvoice.status).toBe("PAID");
    expect(paidInvoice.subscription?.planId).toBe(growth.id);
    expect(paidInvoice.subscription?.status).toBe("ACTIVE");
    const firstPeriodEnd = paidInvoice.subscription!.currentPeriodEnd;

    const secondInvoice = await caller.billing.createInvoice({
      merchantId,
      planId: growth.id,
      billingCycle: "MONTHLY",
    });
    const secondPayment = await caller.billing.submitManualPayment({
      merchantId,
      invoiceId: secondInvoice.invoiceId,
      referenceNo: `TRF3-${suffix}`,
    });
    await adminCaller.billing.admin.verifyPayment({
      paymentId: secondPayment.paymentId,
    });
    const extended = await db.subscription.findFirstOrThrow({
      where: { merchantId },
      orderBy: { createdAt: "desc" },
    });
    expect(extended.currentPeriodEnd.getTime()).toBeGreaterThan(
      firstPeriodEnd.getTime() + 25 * 24 * 60 * 60 * 1000,
    );

    const proInvoice = await caller.billing.createInvoice({
      merchantId,
      planId: pro.id,
      billingCycle: "MONTHLY",
    });
    const proPayment = await caller.billing.submitManualPayment({
      merchantId,
      invoiceId: proInvoice.invoiceId,
      referenceNo: `TRF4-${suffix}`,
    });
    await adminCaller.billing.admin.rejectPayment({
      paymentId: proPayment.paymentId,
      reason: "Bukti transfer tidak jelas",
    });
    const rejected = await db.billingPayment.findUniqueOrThrow({
      where: { id: proPayment.paymentId },
    });
    expect(rejected.status).toBe("FAILED");
    const stillOpen = await db.billingInvoice.findUniqueOrThrow({
      where: { id: proInvoice.invoiceId },
    });
    expect(stillOpen.status).toBe("OPEN");

    const retry = await caller.billing.submitManualPayment({
      merchantId,
      invoiceId: proInvoice.invoiceId,
      referenceNo: `TRF5-${suffix}`,
    });
    await adminCaller.billing.admin.verifyPayment({
      paymentId: retry.paymentId,
    });
    const afterUpgrade = await db.subscription.findFirstOrThrow({
      where: { merchantId },
      orderBy: { createdAt: "desc" },
    });
    expect(afterUpgrade.planId).toBe(pro.id);
    expect(afterUpgrade.status).toBe("ACTIVE");
  });

  it("enforces sale monthly limit from plan features", async () => {
    const setup = await setupOwner();
    const { caller, merchantId, outletId, suffix } = setup;
    const adminCaller = await getAdminCaller();

    const feature = await db.feature.findUniqueOrThrow({
      where: { code: "sale_monthly_limit" },
    });
    const customPlan = await db.plan.create({
      data: {
        code: `TEST-LIMIT-${suffix}`,
        name: "Test Limit",
        priceMonthly: "0",
        planFeatures: {
          create: [
            {
              featureId: feature.id,
              enabled: true,
              limitValue: 1,
            },
          ],
        },
      },
    });
    await adminCaller.billing.admin.changePlan({
      merchantId,
      planId: customPlan.id,
      status: "ACTIVE",
      billingCycle: "MONTHLY",
    });

    const product = await caller.catalog.createProduct({
      merchantId,
      name: `Produk Limit ${suffix}`,
      sku: `SKU-LIMIT-${suffix}`,
      price: "10000",
      costPrice: "5000",
      unit: "pcs",
      minStock: "0",
      trackStock: true,
      isSellable: true,
      isActive: true,
      initialStock: "5",
      initialOutletId: outletId,
    });
    const methods = await caller.catalog.listPaymentMethods({ merchantId });
    const cash = methods.find((method) => method.code === "CASH");
    expect(cash).toBeDefined();
    if (!cash) return;
    await caller.shift.open({ merchantId, outletId, openingCash: "0" });

    await caller.sales.create({
      merchantId,
      outletId,
      items: [{ productId: product.id, qty: "1" }],
      tenders: [{ paymentMethodId: cash.id, amount: "10000" }],
    });
    await expect(
      caller.sales.create({
        merchantId,
        outletId,
        items: [{ productId: product.id, qty: "1" }],
        tenders: [{ paymentMethodId: cash.id, amount: "10000" }],
      }),
    ).rejects.toThrow(/sale_monthly_limit/);

    const freePlan = await db.plan.findUniqueOrThrow({
      where: { code: "FREE" },
    });
    await db.subscription.updateMany({
      where: { merchantId },
      data: { planId: freePlan.id },
    });
    await db.plan.delete({ where: { id: customPlan.id } });
  });

  it("processes billing webhook idempotently", async () => {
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
    const eventId = `evt-${suffix}`;
    const event = {
      eventId,
      type: "payment.paid" as const,
      providerPaymentId: `pay-${suffix}`,
      invoiceNo: invoice.invoiceNo,
      amount: invoice.total,
      paidAt: new Date(),
      raw: { eventId },
    };

    const first = await handleBillingWebhook({
      provider: "TEST_GATEWAY",
      event,
    });
    expect(first).toEqual({ duplicate: false, processed: true });

    const paidInvoice = await db.billingInvoice.findUniqueOrThrow({
      where: { id: invoice.invoiceId },
    });
    expect(paidInvoice.status).toBe("PAID");

    const second = await handleBillingWebhook({
      provider: "TEST_GATEWAY",
      event,
    });
    expect(second).toEqual({ duplicate: true, processed: true });

    const count = await db.billingWebhookEvent.count({
      where: { provider: "TEST_GATEWAY", providerEventId: eventId },
    });
    expect(count).toBe(1);
  });
});
