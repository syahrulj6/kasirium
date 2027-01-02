import type { Prisma } from "~/generated/prisma/client";
import { env } from "~/env";
import { addBillingCycle } from "~/lib/timezone";
import { db } from "~/server/db";
import {
  withTransaction,
  type TransactionClient,
} from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { saveBillingProof } from "~/server/storage/driver";
import { getManualTransferInstructions } from "~/modules/billing/providers/manual";
import {
  getMidtransTransactionStatus,
  isMidtransConfigured,
  mapMidtransStatus,
  midtransProvider,
} from "~/modules/billing/providers/midtrans";
import { handleBillingWebhook } from "~/modules/billing/webhook";
import { createNotification } from "~/modules/notification/service";
import {
  getEffectiveSubscription,
  getUsage,
} from "~/modules/billing/entitlement";

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

function formatInvoicePeriod(
  plan: {
    code: string;
    priceMonthly: Prisma.Decimal;
    priceYearly: Prisma.Decimal | null;
  },
  cycle: "MONTHLY" | "YEARLY",
) {
  const price =
    cycle === "YEARLY"
      ? (plan.priceYearly ?? plan.priceMonthly)
      : plan.priceMonthly;
  return { amount: price };
}

export async function listPlans() {
  const plans = await db.plan.findMany({
    where: { isActive: true },
    include: {
      planFeatures: {
        include: { feature: true },
        orderBy: { feature: { code: "asc" } },
      },
    },
    orderBy: { sortOrder: "asc" },
  });

  return plans.map((plan) => ({
    id: plan.id,
    code: plan.code,
    name: plan.name,
    description: plan.description,
    priceMonthly: plan.priceMonthly.toString(),
    priceYearly: plan.priceYearly?.toString() ?? null,
    currency: plan.currency,
    trialDays: plan.trialDays,
    gracePeriodDays: plan.gracePeriodDays,
    features: plan.planFeatures.map((planFeature) => ({
      code: planFeature.feature.code,
      name: planFeature.feature.name,
      description: planFeature.feature.description,
      type: planFeature.feature.type,
      unit: planFeature.feature.unit,
      enabled: planFeature.enabled,
      limitValue: planFeature.limitValue,
    })),
  }));
}

export async function getSubscriptionOverview(params: { merchantId: string }) {
  const effective = await getEffectiveSubscription(params.merchantId);
  const usage = await getUsage(params.merchantId);
  const bank = getManualTransferInstructions("0");

  return {
    merchantStatus: effective.merchantStatus,
    status: effective.status,
    isFallback: effective.isFallback,
    isWritable: effective.isWritable,
    blockReason: effective.blockReason,
    plan: {
      id: effective.plan.id,
      code: effective.plan.code,
      name: effective.plan.name,
      description: effective.plan.description,
      priceMonthly: effective.plan.priceMonthly.toString(),
      priceYearly: effective.plan.priceYearly?.toString() ?? null,
      currency: effective.plan.currency,
      features: effective.plan.planFeatures.map((planFeature) => ({
        code: planFeature.feature.code,
        name: planFeature.feature.name,
        type: planFeature.feature.type,
        unit: planFeature.feature.unit,
        enabled: planFeature.enabled,
        limitValue: planFeature.limitValue,
      })),
    },
    billingCycle: effective.subscription?.billingCycle ?? null,
    periodStart: effective.periodStart,
    periodEnd: effective.periodEnd,
    trialEndsAt: effective.subscription?.trialEndsAt ?? null,
    cancelAtPeriodEnd: effective.subscription?.cancelAtPeriodEnd ?? false,
    pastDueSince: effective.pastDueSince,
    graceEndsAt: effective.graceEndsAt,
    usage: {
      outlets: usage.outletCount,
      members: usage.memberCount,
      salesThisMonth: usage.saleCount,
    },
    bankTransfer: {
      bankName: bank.bankName,
      accountNumber: bank.accountNumber,
      accountName: bank.accountName,
      instructions: bank.instructions,
    },
    gateways: {
      midtrans: isMidtransConfigured(),
    },
  };
}

async function nextInvoiceNo(
  tx: TransactionClient,
  date: Date,
): Promise<string> {
  const dateKey = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  const lockKey = `billing-invoice:${dateKey}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  const prefix = `INV-BILL-${dateKey}-`;
  const last = await tx.billingInvoice.findFirst({
    where: { invoiceNo: { startsWith: prefix } },
    orderBy: { invoiceNo: "desc" },
    select: { invoiceNo: true },
  });
  const lastSeq = last ? Number(last.invoiceNo.split("-").pop()) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

export async function createInvoice(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: { planId: string; billingCycle: "MONTHLY" | "YEARLY" };
}) {
  const { merchantId, userId, headers, input } = params;
  await expireStalePendingPayments(merchantId);

  const result = await withTransaction(async (tx) => {
    const plan = await tx.plan.findFirst({
      where: { id: input.planId, isActive: true },
    });
    if (!plan) {
      throw new AppError("NOT_FOUND", "Plan tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (plan.code === "FREE") {
      throw new AppError(
        "BAD_REQUEST",
        "Plan Free tidak memerlukan pembayaran",
      );
    }

    const { amount } = formatInvoicePeriod(plan, input.billingCycle);
    if (amount.lte(0)) {
      throw new AppError("BAD_REQUEST", "Harga plan tidak valid");
    }

    const existingOpen = await tx.billingInvoice.findFirst({
      where: {
        merchantId,
        planId: plan.id,
        billingCycle: input.billingCycle,
        status: "OPEN",
        dueAt: { gt: new Date() },
      },
      include: { payments: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (existingOpen) {
      return {
        invoice: existingOpen,
        plan,
        reused: true,
      };
    }

    const now = new Date();
    const dueAt = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
    const periodEnd = addBillingCycle(now, input.billingCycle);
    const invoiceNo = await nextInvoiceNo(tx, now);
    const currentSubscription = await tx.subscription.findFirst({
      where: { merchantId },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    const invoice = await tx.billingInvoice.create({
      data: {
        merchantId,
        subscriptionId: currentSubscription?.id ?? null,
        invoiceNo,
        planId: plan.id,
        billingCycle: input.billingCycle,
        subtotal: amount,
        taxTotal: "0",
        total: amount,
        status: "OPEN",
        dueAt,
        periodStart: now,
        periodEnd,
      },
      include: { payments: true },
    });

    await recordActivity(tx, {
      merchantId,
      type: "INVOICE_CREATED",
      description: `Invoice ${invoiceNo} dibuat untuk plan ${plan.name}`,
      actorUserId: userId,
      metadata: { invoiceId: invoice.id, total: amount.toString() },
    });
    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "billing.invoice_created",
      entityType: "BillingInvoice",
      entityId: invoice.id,
      afterData: {
        invoiceNo,
        planCode: plan.code,
        total: amount.toString(),
      },
      headers,
    });

    return { invoice, plan, reused: false };
  });

  return {
    invoiceId: result.invoice.id,
    invoiceNo: result.invoice.invoiceNo,
    status: result.invoice.status,
    subtotal: result.invoice.subtotal.toString(),
    total: result.invoice.total.toString(),
    dueAt: result.invoice.dueAt,
    periodStart: result.invoice.periodStart,
    periodEnd: result.invoice.periodEnd,
    planName: result.plan.name,
    billingCycle: result.invoice.billingCycle,
    reused: result.reused,
    instructions: getManualTransferInstructions(
      result.invoice.total.toString(),
    ),
  };
}

async function expireStalePendingPayments(merchantId: string) {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await db.billingPayment.updateMany({
    where: {
      merchantId,
      status: "PENDING",
      OR: [
        { invoice: { dueAt: { lt: new Date() } } },
        { createdAt: { lt: cutoff } },
      ],
    },
    data: { status: "FAILED" },
  });
}

export async function cancelPendingPayment(params: {
  merchantId: string;
  paymentId: string;
  userId: string;
  headers: Headers;
}) {
  const { merchantId, paymentId, userId, headers } = params;
  return withTransaction(async (tx) => {
    const payment = await tx.billingPayment.findFirst({
      where: { id: paymentId, merchantId },
      include: { invoice: { select: { invoiceNo: true } } },
    });
    if (!payment) {
      throw new AppError("NOT_FOUND", "Pembayaran tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (payment.status !== "PENDING") {
      throw new AppError("CONFLICT", "Pembayaran tidak dalam status PENDING", {
        httpStatus: 409,
      });
    }

    await tx.billingPayment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        rawPayload: {
          ...(typeof payment.rawPayload === "object" &&
          payment.rawPayload !== null
            ? payment.rawPayload
            : {}),
          cancelledByUserId: userId,
          cancelledAt: new Date().toISOString(),
        },
      },
    });

    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "billing.payment_cancelled",
      entityType: "BillingPayment",
      entityId: payment.id,
      beforeData: { status: "PENDING" },
      afterData: { status: "FAILED", invoiceNo: payment.invoice.invoiceNo },
      headers,
    });

    return { paymentId: payment.id, status: "FAILED" };
  });
}

export async function syncMidtransPayment(params: {
  merchantId: string;
  invoiceId: string;
  userId: string;
}) {
  if (!isMidtransConfigured()) {
    throw new AppError("BAD_REQUEST", "Midtrans belum dikonfigurasi");
  }
  const invoice = await db.billingInvoice.findFirst({
    where: { id: params.invoiceId, merchantId: params.merchantId },
    include: {
      payments: {
        where: { provider: "MIDTRANS" },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
  });
  if (!invoice) {
    throw new AppError("NOT_FOUND", "Invoice tidak ditemukan", {
      httpStatus: 404,
    });
  }
  const payment = invoice.payments[0];
  if (!payment) {
    throw new AppError("BAD_REQUEST", "Belum ada pembayaran Midtrans");
  }

  let statusData;
  try {
    statusData = await getMidtransTransactionStatus(invoice.invoiceNo);
  } catch (error) {
    throw new AppError(
      "BAD_REQUEST",
      error instanceof Error ? error.message : "Gagal cek status Midtrans",
    );
  }

  const transactionStatus = statusData.transaction_status ?? "unknown";
  const type = mapMidtransStatus(transactionStatus);
  if (type && type !== "payment.pending") {
    await handleBillingWebhook({
      provider: "MIDTRANS",
      event: {
        eventId: `sync:${statusData.transaction_id ?? invoice.invoiceNo}:${transactionStatus}`,
        type,
        providerPaymentId: statusData.transaction_id ?? invoice.invoiceNo,
        invoiceNo: invoice.invoiceNo,
        amount: statusData.gross_amount ?? payment.amount.toString(),
        paidAt: statusData.settlement_time
          ? new Date(statusData.settlement_time)
          : statusData.transaction_time
            ? new Date(statusData.transaction_time)
            : undefined,
        raw: statusData,
      },
    });
  }

  return {
    invoiceId: invoice.id,
    transactionStatus,
    mappedType: type ?? "unknown",
  };
}

export async function createMidtransCheckout(params: {
  merchantId: string;
  invoiceId: string;
  userId: string;
  headers: Headers;
}) {
  if (!isMidtransConfigured()) {
    throw new AppError(
      "BAD_REQUEST",
      "Pembayaran Midtrans belum dikonfigurasi",
    );
  }

  const { merchantId, invoiceId, userId, headers } = params;
  await expireStalePendingPayments(merchantId);
  const invoice = await db.billingInvoice.findFirst({
    where: { id: invoiceId, merchantId },
    include: {
      merchant: {
        select: { owner: { select: { email: true } } },
      },
    },
  });
  if (!invoice) {
    throw new AppError("NOT_FOUND", "Invoice tidak ditemukan", {
      httpStatus: 404,
    });
  }
  if (invoice.status !== "OPEN") {
    throw new AppError("CONFLICT", "Invoice tidak dapat dibayar", {
      httpStatus: 409,
    });
  }
  if (invoice.dueAt < new Date()) {
    throw new AppError("CONFLICT", "Invoice sudah kedaluwarsa", {
      httpStatus: 409,
    });
  }

  const pending = await db.billingPayment.findFirst({
    where: { invoiceId: invoice.id, status: "PENDING" },
    select: { id: true },
  });
  if (pending) {
    throw new AppError(
      "CONFLICT",
      "Masih ada pembayaran yang menunggu verifikasi",
      { httpStatus: 409 },
    );
  }

  let checkout;
  try {
    checkout = await midtransProvider.createCheckout({
      merchantId,
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      amount: invoice.total.toString(),
      currency: invoice.currency,
      customerEmail: invoice.merchant.owner.email,
      successUrl: `${env.NEXT_PUBLIC_BASE_URL}/dashboard/billing?invoice=${invoice.invoiceNo}`,
      failureUrl: `${env.NEXT_PUBLIC_BASE_URL}/dashboard/billing?invoice=${invoice.invoiceNo}&status=failed`,
    });
  } catch (error) {
    throw new AppError(
      "BAD_REQUEST",
      error instanceof Error
        ? error.message
        : "Gagal memulai pembayaran Midtrans",
    );
  }
  if (!checkout.checkoutUrl) {
    throw new AppError("BAD_REQUEST", "Midtrans tidak mengembalikan URL bayar");
  }
  const checkoutUrl = checkout.checkoutUrl;

  return withTransaction(async (tx) => {
    const payment = await tx.billingPayment.create({
      data: {
        invoiceId: invoice.id,
        merchantId,
        provider: "MIDTRANS",
        providerPaymentId: checkout.providerRef,
        amount: invoice.total,
        status: "PENDING",
        method: "SNAP",
        rawPayload: { checkoutUrl },
      },
    });

    await recordActivity(tx, {
      merchantId,
      type: "PAYMENT_RECEIVED",
      description: `Checkout Midtrans dibuat untuk ${invoice.invoiceNo}`,
      actorUserId: userId,
      metadata: { paymentId: payment.id },
    });
    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "billing.checkout_created",
      entityType: "BillingPayment",
      entityId: payment.id,
      afterData: {
        invoiceNo: invoice.invoiceNo,
        provider: "MIDTRANS",
        amount: invoice.total.toString(),
      },
      headers,
    });

    return { paymentId: payment.id, checkoutUrl };
  });
}

export async function listInvoices(params: {
  merchantId: string;
  input: { page: number; pageSize: number };
}) {
  const [items, total] = await Promise.all([
    db.billingInvoice.findMany({
      where: { merchantId: params.merchantId },
      include: {
        plan: { select: { id: true, code: true, name: true } },
        payments: { orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
      skip: (params.input.page - 1) * params.input.pageSize,
      take: params.input.pageSize,
    }),
    db.billingInvoice.count({ where: { merchantId: params.merchantId } }),
  ]);

  return {
    items: items.map((invoice) => ({
      id: invoice.id,
      invoiceNo: invoice.invoiceNo,
      planCode: invoice.plan.code,
      planName: invoice.plan.name,
      billingCycle: invoice.billingCycle,
      subtotal: invoice.subtotal.toString(),
      total: invoice.total.toString(),
      amountPaid: invoice.amountPaid.toString(),
      status:
        invoice.status === "OPEN" && invoice.dueAt < new Date()
          ? "EXPIRED"
          : invoice.status,
      dueAt: invoice.dueAt,
      paidAt: invoice.paidAt,
      periodStart: invoice.periodStart,
      periodEnd: invoice.periodEnd,
      createdAt: invoice.createdAt,
      payments: invoice.payments.map((payment) => ({
        id: payment.id,
        provider: payment.provider,
        amount: payment.amount.toString(),
        status: payment.status,
        method: payment.method,
        referenceNo: payment.referenceNo,
        proofUrl: payment.proofUrl,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
      })),
    })),
    total,
    page: params.input.page,
    pageSize: params.input.pageSize,
  };
}

export async function uploadBillingProof(params: {
  merchantId: string;
  base64: string;
  mimeType: string;
}) {
  try {
    const stored = await saveBillingProof({
      merchantId: params.merchantId,
      base64: params.base64,
      mimeType: params.mimeType,
    });
    return { proofUrl: stored.url };
  } catch (error) {
    throw new AppError(
      "BAD_REQUEST",
      error instanceof Error ? error.message : "Gagal menyimpan bukti",
    );
  }
}

export async function submitManualPayment(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: {
    invoiceId: string;
    referenceNo: string;
    proofUrl?: string;
    notes?: string;
  };
}) {
  const { merchantId, userId, headers, input } = params;
  await expireStalePendingPayments(merchantId);

  return withTransaction(async (tx) => {
    const invoice = await tx.billingInvoice.findFirst({
      where: { id: input.invoiceId, merchantId },
      include: { payments: { where: { status: "PENDING" } } },
    });
    if (!invoice) {
      throw new AppError("NOT_FOUND", "Invoice tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (invoice.status !== "OPEN") {
      throw new AppError("CONFLICT", "Invoice tidak dapat dibayar", {
        httpStatus: 409,
      });
    }
    if (invoice.dueAt < new Date()) {
      throw new AppError("CONFLICT", "Invoice sudah kedaluwarsa", {
        httpStatus: 409,
      });
    }
    if (invoice.payments.length > 0) {
      throw new AppError(
        "CONFLICT",
        "Masih ada pembayaran yang menunggu verifikasi",
        { httpStatus: 409 },
      );
    }

    const payment = await tx.billingPayment.create({
      data: {
        invoiceId: invoice.id,
        merchantId,
        provider: "MANUAL_TRANSFER",
        amount: invoice.total,
        status: "PENDING",
        method: "BANK_TRANSFER",
        referenceNo: input.referenceNo,
        proofUrl: input.proofUrl ?? null,
        rawPayload: input.notes ? { notes: input.notes } : undefined,
      },
    });

    await recordActivity(tx, {
      merchantId,
      type: "PAYMENT_RECEIVED",
      description: `Bukti pembayaran untuk ${invoice.invoiceNo} dikirim`,
      actorUserId: userId,
      metadata: { paymentId: payment.id },
    });
    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "billing.payment_submitted",
      entityType: "BillingPayment",
      entityId: payment.id,
      afterData: {
        invoiceNo: invoice.invoiceNo,
        amount: invoice.total.toString(),
        referenceNo: input.referenceNo,
      },
      headers,
    });

    return { paymentId: payment.id, status: payment.status };
  });
}

function computeRenewalPeriodEnd(
  subscription: {
    planId: string;
    currentPeriodStart: Date;
    currentPeriodEnd: Date;
    billingCycle: "MONTHLY" | "YEARLY";
  },
  invoice: {
    planId: string;
    billingCycle: "MONTHLY" | "YEARLY";
    periodStart: Date;
    periodEnd: Date;
  },
  now: Date,
) {
  const samePlan =
    subscription.planId === invoice.planId &&
    subscription.billingCycle === invoice.billingCycle;
  if (samePlan && subscription.currentPeriodEnd > now) {
    return {
      planId: invoice.planId,
      billingCycle: invoice.billingCycle,
      currentPeriodStart: subscription.currentPeriodStart,
      currentPeriodEnd: addBillingCycle(
        subscription.currentPeriodEnd,
        invoice.billingCycle,
      ),
    };
  }
  return {
    planId: invoice.planId,
    billingCycle: invoice.billingCycle,
    currentPeriodStart: now,
    currentPeriodEnd: addBillingCycle(now, invoice.billingCycle),
  };
}

export async function verifyPayment(params: {
  paymentId: string;
  adminUserId: string;
  headers: Headers;
}) {
  const { paymentId, adminUserId, headers } = params;

  return withTransaction(async (tx) => {
    const payment = await tx.billingPayment.findUnique({
      where: { id: paymentId },
      include: {
        invoice: {
          include: {
            subscription: true,
          },
        },
      },
    });
    if (!payment) {
      throw new AppError("NOT_FOUND", "Pembayaran tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (payment.status !== "PENDING") {
      throw new AppError("CONFLICT", "Pembayaran tidak dalam status PENDING", {
        httpStatus: 409,
      });
    }

    const invoice = payment.invoice;
    const now = new Date();

    await tx.billingPayment.update({
      where: { id: payment.id },
      data: {
        status: "PAID",
        paidAt: now,
        verifiedByUserId: adminUserId,
        verifiedAt: now,
      },
    });

    await tx.billingInvoice.update({
      where: { id: invoice.id },
      data: {
        status: "PAID",
        amountPaid: payment.amount,
        paidAt: now,
      },
    });

    let existingSubscription = invoice.subscription;
    let subscriptionId = invoice.subscriptionId;

    if (!existingSubscription) {
      existingSubscription = await tx.subscription.findFirst({
        where: { merchantId: invoice.merchantId },
        orderBy: { createdAt: "desc" },
      });
    }

    if (existingSubscription) {
      const period = computeRenewalPeriodEnd(
        {
          planId: existingSubscription.planId,
          currentPeriodStart: existingSubscription.currentPeriodStart,
          currentPeriodEnd: existingSubscription.currentPeriodEnd,
          billingCycle: existingSubscription.billingCycle,
        },
        {
          planId: invoice.planId,
          billingCycle: invoice.billingCycle,
          periodStart: invoice.periodStart,
          periodEnd: invoice.periodEnd,
        },
        now,
      );
      await tx.subscription.update({
        where: { id: existingSubscription.id },
        data: {
          planId: period.planId,
          billingCycle: period.billingCycle,
          currentPeriodStart: period.currentPeriodStart,
          currentPeriodEnd: period.currentPeriodEnd,
          status: "ACTIVE",
          trialEndsAt: null,
          pastDueSince: null,
          cancelAtPeriodEnd: false,
          canceledAt: null,
        },
      });
    } else {
      const created = await tx.subscription.create({
        data: {
          merchantId: invoice.merchantId,
          planId: invoice.planId,
          status: "ACTIVE",
          billingCycle: invoice.billingCycle,
          currentPeriodStart: now,
          currentPeriodEnd: addBillingCycle(now, invoice.billingCycle),
        },
      });
      subscriptionId = created.id;
      await tx.billingInvoice.update({
        where: { id: invoice.id },
        data: { subscriptionId: created.id },
      });
    }

    await recordActivity(tx, {
      merchantId: invoice.merchantId,
      type: "PAYMENT_VERIFIED",
      description: `Pembayaran invoice ${invoice.invoiceNo} diverifikasi`,
      actorUserId: adminUserId,
      metadata: { invoiceId: invoice.id, paymentId: payment.id },
    });
    await recordActivity(tx, {
      merchantId: invoice.merchantId,
      type: "SUBSCRIPTION_CHANGED",
      description: `Langganan diperbarui melalui invoice ${invoice.invoiceNo}`,
      actorUserId: adminUserId,
    });

    const merchant = await tx.merchant.findUnique({
      where: { id: invoice.merchantId },
      select: { ownerUserId: true },
    });
    await createNotification(tx, {
      merchantId: invoice.merchantId,
      userId: merchant?.ownerUserId ?? null,
      type: "BILLING_PAYMENT_VERIFIED",
      title: "Pembayaran terverifikasi",
      body: `Pembayaran invoice ${invoice.invoiceNo} telah diverifikasi.`,
    });
    await recordAudit(tx, {
      merchantId: invoice.merchantId,
      actorUserId: adminUserId,
      action: "billing.payment_verified",
      entityType: "BillingPayment",
      entityId: payment.id,
      beforeData: { status: "PENDING" },
      afterData: {
        status: "PAID",
        invoiceNo: invoice.invoiceNo,
        subscriptionId,
      },
      headers,
    });

    return {
      paymentId: payment.id,
      invoiceId: invoice.id,
      subscriptionId,
      status: "PAID",
    };
  });
}

export async function rejectPayment(params: {
  paymentId: string;
  reason: string;
  adminUserId: string;
  headers: Headers;
}) {
  const { paymentId, reason, adminUserId, headers } = params;

  return withTransaction(async (tx) => {
    const payment = await tx.billingPayment.findUnique({
      where: { id: paymentId },
      include: {
        invoice: { select: { id: true, invoiceNo: true, merchantId: true } },
      },
    });
    if (!payment) {
      throw new AppError("NOT_FOUND", "Pembayaran tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (payment.status !== "PENDING") {
      throw new AppError("CONFLICT", "Pembayaran tidak dalam status PENDING", {
        httpStatus: 409,
      });
    }

    await tx.billingPayment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        verifiedByUserId: adminUserId,
        verifiedAt: new Date(),
        rawPayload: {
          ...(typeof payment.rawPayload === "object" &&
          payment.rawPayload !== null
            ? payment.rawPayload
            : {}),
          rejectionReason: reason,
        },
      },
    });

    await recordAudit(tx, {
      merchantId: payment.merchantId,
      actorUserId: adminUserId,
      action: "billing.payment_rejected",
      entityType: "BillingPayment",
      entityId: payment.id,
      beforeData: { status: "PENDING" },
      afterData: { status: "FAILED", reason },
      headers,
    });

    const merchant = await tx.merchant.findUnique({
      where: { id: payment.merchantId },
      select: { ownerUserId: true },
    });
    await createNotification(tx, {
      merchantId: payment.merchantId,
      userId: merchant?.ownerUserId ?? null,
      type: "BILLING_PAYMENT_REJECTED",
      title: "Pembayaran ditolak",
      body: `Pembayaran invoice ${payment.invoice.invoiceNo} ditolak: ${reason}`,
    });

    return { paymentId: payment.id, status: "FAILED" };
  });
}

export async function listPaymentsForAdmin(params: {
  status?: "PENDING" | "PAID" | "FAILED" | "REFUNDED";
  page: number;
  pageSize: number;
}) {
  const [items, total] = await Promise.all([
    db.billingPayment.findMany({
      where: {
        ...(params.status ? { status: params.status } : {}),
      },
      include: {
        invoice: {
          include: {
            plan: { select: { name: true, code: true } },
            merchant: { select: { id: true, name: true, slug: true } },
          },
        },
        verifiedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    db.billingPayment.count({
      where: { ...(params.status ? { status: params.status } : {}) },
    }),
  ]);

  return {
    items: items.map((payment) => ({
      id: payment.id,
      provider: payment.provider,
      amount: payment.amount.toString(),
      status: payment.status,
      method: payment.method,
      referenceNo: payment.referenceNo,
      proofUrl: payment.proofUrl,
      rawPayload: payment.rawPayload,
      createdAt: payment.createdAt,
      paidAt: payment.paidAt,
      verifiedByName: payment.verifiedBy?.name ?? null,
      invoiceId: payment.invoice.id,
      invoiceNo: payment.invoice.invoiceNo,
      invoiceStatus: payment.invoice.status,
      invoiceTotal: payment.invoice.total.toString(),
      planName: payment.invoice.plan.name,
      planCode: payment.invoice.plan.code,
      billingCycle: payment.invoice.billingCycle,
      merchantId: payment.invoice.merchant.id,
      merchantName: payment.invoice.merchant.name,
      merchantSlug: payment.invoice.merchant.slug,
    })),
    total,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function listMerchantsForAdmin(params: {
  search?: string;
  page: number;
  pageSize: number;
}) {
  const where = {
    deletedAt: null,
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: "insensitive" as const } },
            { slug: { contains: params.search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.merchant.findMany({
      where,
      include: {
        owner: { select: { name: true, email: true } },
        subscriptions: {
          orderBy: { createdAt: "desc" },
          take: 1,
          include: {
            plan: {
              select: { id: true, code: true, name: true },
            },
          },
        },
        _count: { select: { outlets: true, members: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    db.merchant.count({ where }),
  ]);

  return {
    items: items.map((merchant) => {
      const subscription = merchant.subscriptions[0] ?? null;
      return {
        id: merchant.id,
        name: merchant.name,
        slug: merchant.slug,
        status: merchant.status,
        ownerName: merchant.owner.name,
        ownerEmail: merchant.owner.email,
        outlets: merchant._count.outlets,
        members: merchant._count.members,
        subscription: subscription
          ? {
              id: subscription.id,
              planId: subscription.plan.id,
              planCode: subscription.plan.code,
              planName: subscription.plan.name,
              status: subscription.status,
              billingCycle: subscription.billingCycle,
              currentPeriodEnd: subscription.currentPeriodEnd,
            }
          : null,
      };
    }),
    total,
    page: params.page,
    pageSize: params.pageSize,
  };
}

export async function adminChangePlan(params: {
  merchantId: string;
  planId: string;
  status: "TRIALING" | "ACTIVE" | "PAST_DUE" | "CANCELED" | "EXPIRED";
  billingCycle: "MONTHLY" | "YEARLY";
  periodMonths?: number;
  adminUserId: string;
  headers: Headers;
}) {
  const {
    merchantId,
    planId,
    status,
    billingCycle,
    periodMonths,
    adminUserId,
    headers,
  } = params;

  return withTransaction(async (tx) => {
    const plan = await tx.plan.findFirst({
      where: { id: planId, isActive: true },
      select: { id: true, code: true, name: true, trialDays: true },
    });
    if (!plan) {
      throw new AppError("NOT_FOUND", "Plan tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const now = new Date();
    const existing = await tx.subscription.findFirst({
      where: { merchantId },
      orderBy: { createdAt: "desc" },
    });

    const periodEnd =
      periodMonths !== undefined
        ? addMonths(now, periodMonths)
        : addBillingCycle(now, billingCycle);

    let subscriptionId: string;
    if (existing) {
      await tx.subscription.update({
        where: { id: existing.id },
        data: {
          planId: plan.id,
          status,
          billingCycle,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          trialEndsAt: status === "TRIALING" ? periodEnd : null,
          pastDueSince: status === "PAST_DUE" ? now : null,
          cancelAtPeriodEnd: status === "CANCELED",
          canceledAt: status === "CANCELED" ? now : null,
        },
      });
      subscriptionId = existing.id;
    } else {
      const created = await tx.subscription.create({
        data: {
          merchantId,
          planId: plan.id,
          status,
          billingCycle,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          trialEndsAt: status === "TRIALING" ? periodEnd : null,
          pastDueSince: status === "PAST_DUE" ? now : null,
        },
      });
      subscriptionId = created.id;
    }

    await recordActivity(tx, {
      merchantId,
      type: "SUBSCRIPTION_CHANGED",
      description: `Plan diubah menjadi ${plan.name} (${status}) oleh admin`,
      actorUserId: adminUserId,
    });
    await recordAudit(tx, {
      merchantId,
      actorUserId: adminUserId,
      action: "billing.plan_changed",
      entityType: "Subscription",
      entityId: subscriptionId,
      beforeData: existing
        ? { planId: existing.planId, status: existing.status }
        : undefined,
      afterData: { planCode: plan.code, status, periodEnd },
      headers,
    });

    return { subscriptionId, status, periodEnd };
  });
}
