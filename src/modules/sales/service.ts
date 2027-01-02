import crypto from "node:crypto";

import { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";
import {
  withTransaction,
  type TransactionClient,
} from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import type { MembershipContext } from "~/server/auth/memberships";
import { getMonthRange } from "~/lib/timezone";
import { logger } from "~/server/logger";
import { assertLimit, assertWritable } from "~/modules/billing/entitlement";
import {
  createNotification,
  notifyLowStockIfNeeded,
} from "~/modules/notification/service";
import {
  consumeStockForSale,
  restockForSale,
} from "~/modules/inventory/service";
import { getActiveMerchantGatewayConfig } from "~/modules/payment-gateway/service";
import {
  createMidtransQrisCharge,
  getMidtransPosStatus,
  mapMidtransPosStatus,
  type MidtransPosWebhookEvent,
} from "~/modules/payment-gateway/midtrans";
import {
  calculateRefund,
  calculateSale,
  calculateTenders,
  toDecimal,
} from "~/modules/sales/calculator";
import type {
  CreateSaleInput,
  ListSalesInput,
  MidtransQrisSaleInput,
  PreviewSaleInput,
  RefundSaleInput,
} from "~/modules/sales/schemas";

const D = Prisma.Decimal;

const saleInclude = {
  outlet: { select: { id: true, name: true, code: true } },
  cashier: { select: { id: true, name: true } },
  customer: { select: { id: true, name: true } },
  items: true,
  discounts: true,
  taxes: true,
  payments: {
    include: {
      paymentMethod: {
        select: { id: true, code: true, name: true, type: true },
      },
    },
  },
  debt: true,
  refunds: {
    include: { items: true },
  },
} satisfies Prisma.SaleInclude;

type SaleWithRelations = Prisma.SaleGetPayload<{
  include: typeof saleInclude;
}>;

function mapPayment(payment: SaleWithRelations["payments"][number]) {
  return {
    id: payment.id,
    paymentMethodId: payment.paymentMethodId,
    paymentMethodCode: payment.paymentMethod.code,
    paymentMethodName: payment.paymentMethod.name,
    paymentMethodType: payment.paymentMethod.type,
    direction: payment.direction,
    amount: payment.amount.toString(),
    tenderedAmount: payment.tenderedAmount?.toString() ?? null,
    changeAmount: payment.changeAmount.toString(),
    referenceNo: payment.referenceNo,
    status: payment.status,
    paidAt: payment.paidAt,
    provider: payment.provider,
    providerOrderId: payment.providerOrderId,
    providerPaymentId: payment.providerPaymentId,
    qrUrl: payment.qrUrl,
    expiresAt: payment.expiresAt,
  };
}

function mapSale(sale: SaleWithRelations) {
  return {
    id: sale.id,
    receiptNo: sale.receiptNo,
    status: sale.status,
    outletId: sale.outletId,
    outletName: sale.outlet.name,
    outletCode: sale.outlet.code,
    cashierUserId: sale.cashierUserId,
    cashierName: sale.cashier.name,
    customerId: sale.customerId,
    customerName: sale.customer?.name ?? null,
    shiftId: sale.shiftId,
    subtotal: sale.subtotal.toString(),
    itemDiscountTotal: sale.itemDiscountTotal.toString(),
    saleDiscountTotal: sale.saleDiscountTotal.toString(),
    discountTotal: sale.discountTotal.toString(),
    taxableAmount: sale.taxableAmount.toString(),
    taxTotal: sale.taxTotal.toString(),
    total: sale.total.toString(),
    paidTotal: sale.paidTotal.toString(),
    changeTotal: sale.changeTotal.toString(),
    notes: sale.notes,
    soldAt: sale.soldAt,
    voidedAt: sale.voidedAt,
    voidedByUserId: sale.voidedByUserId,
    voidReason: sale.voidReason,
    items: sale.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.productNameSnapshot,
      sku: item.skuSnapshot,
      qty: item.qty.toString(),
      unitPrice: item.unitPrice.toString(),
      unitCost: item.unitCost.toString(),
      discountTotal: item.discountTotal.toString(),
      taxTotal: item.taxTotal.toString(),
      lineTotal: item.lineTotal.toString(),
      refundedQty: item.refundedQty.toString(),
      notes: item.notes,
    })),
    payments: sale.payments.map(mapPayment),
    debt: sale.debt
      ? {
          id: sale.debt.id,
          customerId: sale.debt.customerId,
          originalAmount: sale.debt.originalAmount.toString(),
          paidAmount: sale.debt.paidAmount.toString(),
          remainingAmount: sale.debt.remainingAmount.toString(),
          status: sale.debt.status,
          dueDate: sale.debt.dueDate,
        }
      : null,
    refunds: sale.refunds.map((refund) => ({
      id: refund.id,
      refundNo: refund.refundNo,
      type: refund.type,
      reason: refund.reason,
      total: refund.total.toString(),
      taxTotal: refund.taxTotal.toString(),
      restock: refund.restock,
      refundedAt: refund.refundedAt,
      items: refund.items.map((item) => ({
        id: item.id,
        saleItemId: item.saleItemId,
        productId: item.productId,
        qty: item.qty.toString(),
        unitPrice: item.unitPrice.toString(),
        amount: item.amount.toString(),
      })),
    })),
  };
}

async function findSaleById(
  client: TransactionClient | typeof db,
  merchantId: string,
  saleId: string,
) {
  return client.sale.findFirst({
    where: { id: saleId, merchantId },
    include: saleInclude,
  });
}

async function nextReceiptNo(
  tx: TransactionClient,
  outlet: { id: string; code: string },
  dateKey: string,
) {
  const lockKey = `receipt:${outlet.id}:${dateKey}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

  const prefix = `INV/${outlet.code}/${dateKey}/`;
  const last = await tx.sale.findFirst({
    where: { outletId: outlet.id, receiptNo: { startsWith: prefix } },
    orderBy: { receiptNo: "desc" },
    select: { receiptNo: true },
  });

  const lastSeq = last ? Number(last.receiptNo.slice(prefix.length)) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

function formatDateKey(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}${month}${day}`;
}

function checkDiscountLimit(
  discount: { type: "PERCENT" | "AMOUNT"; value: string } | undefined,
  baseAmount: Prisma.Decimal,
  maxPercent: number | null,
) {
  if (!discount || maxPercent === null) return;
  const value = Number(discount.value);
  const percent =
    discount.type === "PERCENT"
      ? value
      : baseAmount.gt(0)
        ? (value / Number(baseAmount)) * 100
        : 0;
  if (percent > maxPercent) {
    throw new AppError(
      "DISCOUNT_LIMIT_EXCEEDED",
      `Diskon melebihi batas maksimum ${maxPercent}%`,
      { httpStatus: 403, details: { maxDiscountPercent: maxPercent, percent } },
    );
  }
}

type SaleDraftInput = {
  items: Array<{
    productId: string;
    qty: string;
    notes?: string;
    discount?: {
      type: "PERCENT" | "AMOUNT";
      value: string;
      reason?: string;
    };
  }>;
  discount?: {
    type: "PERCENT" | "AMOUNT";
    value: string;
    reason?: string;
  };
  taxId?: string;
};

function toSaleAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError(
    "BAD_REQUEST",
    error instanceof Error ? error.message : "Gagal menghitung penjualan",
  );
}

async function calculateSaleDraft(
  tx: TransactionClient,
  params: {
    merchantId: string;
    outletId: string;
    input: SaleDraftInput;
  },
) {
  const { merchantId, outletId, input } = params;
  const productIds = [...new Set(input.items.map((item) => item.productId))];
  const products = await tx.product.findMany({
    where: {
      id: { in: productIds },
      merchantId,
      deletedAt: null,
    },
    include: {
      tax: true,
      productOutlets: { where: { outletId } },
    },
  });

  if (products.length !== productIds.length) {
    throw new AppError("NOT_FOUND", "Ada produk yang tidak ditemukan", {
      httpStatus: 404,
    });
  }

  const productById = new Map(products.map((product) => [product.id, product]));

  const saleTax = input.taxId
    ? await tx.tax.findFirst({
        where: { id: input.taxId, merchantId, isActive: true },
      })
    : null;
  if (input.taxId && !saleTax) {
    throw new AppError("NOT_FOUND", "Pajak tidak ditemukan", {
      httpStatus: 404,
    });
  }

  const calcItems = input.items.map((item) => {
    const product = productById.get(item.productId);
    if (!product) {
      throw new AppError("NOT_FOUND", "Produk tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (!product.isActive || !product.isSellable) {
      throw new AppError(
        "PRODUCT_NOT_SELLABLE",
        `Produk ${product.name} tidak dapat dijual`,
        { httpStatus: 400 },
      );
    }

    const override = product.productOutlets[0];
    const unitPrice = override?.price ?? product.price;
    const unitCost = override?.costPrice ?? product.costPrice;
    const tax = product.tax ?? saleTax;

    return {
      product,
      unitPrice: unitPrice.toString(),
      unitCost: unitCost.toString(),
      tax: tax
        ? { rate: tax.rate.toString(), isInclusive: tax.isInclusive }
        : undefined,
    };
  });

  let calc;
  try {
    calc = calculateSale({
      items: calcItems.map((item, index) => {
        const inputItem = input.items[index];
        return {
          qty: inputItem?.qty ?? "0",
          unitPrice: item.unitPrice,
          discount: inputItem?.discount
            ? {
                type: inputItem.discount.type,
                value: inputItem.discount.value,
              }
            : undefined,
          tax: item.tax,
        };
      }),
      saleDiscount: input.discount
        ? { type: input.discount.type, value: input.discount.value }
        : undefined,
    });
  } catch (error) {
    throw toSaleAppError(error);
  }

  return { calc, calcItems, saleTax };
}

type SaleDraft = Awaited<ReturnType<typeof calculateSaleDraft>>;

async function persistSaleItems(
  tx: TransactionClient,
  params: {
    saleId: string;
    calc: SaleDraft["calc"];
    calcItems: SaleDraft["calcItems"];
    saleTax: SaleDraft["saleTax"];
    input: SaleDraftInput;
  },
) {
  const { saleId, calc, calcItems, saleTax, input } = params;
  const saleItems = [];

  for (let index = 0; index < calc.items.length; index += 1) {
    const itemCalc = calc.items[index]!;
    const productInfo = calcItems[index]!;
    const inputItem = input.items[index]!;

    const saleItem = await tx.saleItem.create({
      data: {
        saleId,
        productId: productInfo.product.id,
        productNameSnapshot: productInfo.product.name,
        skuSnapshot: productInfo.product.sku,
        qty: itemCalc.qty,
        unitPrice: itemCalc.unitPrice,
        unitCost: productInfo.unitCost,
        discountTotal: itemCalc.itemDiscountAmount.plus(
          itemCalc.saleDiscountShare,
        ),
        taxTotal: itemCalc.taxAmount,
        lineTotal: itemCalc.lineTotal,
        notes: inputItem.notes ?? null,
      },
    });
    saleItems.push({ saleItem, itemCalc, productInfo });

    if (inputItem.discount) {
      await tx.saleDiscount.create({
        data: {
          saleId,
          saleItemId: saleItem.id,
          type: inputItem.discount.type,
          value: inputItem.discount.value,
          amount: itemCalc.itemDiscountAmount,
          reason: inputItem.discount.reason ?? null,
        },
      });
    }

    if (itemCalc.taxAmount.gt(0) && productInfo.tax) {
      const taxSource = productInfo.product.tax ?? saleTax;
      await tx.saleTax.create({
        data: {
          saleId,
          saleItemId: saleItem.id,
          taxId: taxSource?.id ?? null,
          nameSnapshot: taxSource?.name ?? "Pajak",
          rate: productInfo.tax.rate,
          isInclusive: productInfo.tax.isInclusive,
          amount: itemCalc.taxAmount,
        },
      });
    }
  }

  if (input.discount) {
    await tx.saleDiscount.create({
      data: {
        saleId,
        type: input.discount.type,
        value: input.discount.value,
        amount: calc.saleDiscountTotal,
        reason: input.discount.reason ?? null,
      },
    });
  }

  return saleItems;
}

export async function previewSale(params: {
  merchantId: string;
  outletId: string;
  input: PreviewSaleInput;
}) {
  return withTransaction(async (tx) => {
    const { calc, calcItems } = await calculateSaleDraft(tx, {
      merchantId: params.merchantId,
      outletId: params.outletId,
      input: params.input,
    });

    return {
      items: calc.items.map((item, index) => {
        const productInfo = calcItems[index]!;
        return {
          productId: productInfo.product.id,
          productName: productInfo.product.name,
          qty: item.qty.toString(),
          unitPrice: item.unitPrice.toString(),
          discountAmount: item.itemDiscountAmount
            .plus(item.saleDiscountShare)
            .toString(),
          taxAmount: item.taxAmount.toString(),
          lineTotal: item.lineTotal.toString(),
        };
      }),
      subtotal: calc.subtotal.toString(),
      itemDiscountTotal: calc.itemDiscountTotal.toString(),
      saleDiscountTotal: calc.saleDiscountTotal.toString(),
      discountTotal: calc.discountTotal.toString(),
      taxableAmount: calc.taxableAmount.toString(),
      taxTotal: calc.taxTotal.toString(),
      total: calc.total.toString(),
    };
  });
}

export async function createSale(params: {
  merchantId: string;
  outlet: { id: string; code: string };
  userId: string;
  canDiscount: boolean;
  maxDiscountPercent: number | null;
  headers: Headers;
  input: CreateSaleInput;
}) {
  const { merchantId, outlet, userId, headers, input } = params;

  return withTransaction(async (tx) => {
    if (input.idempotencyKey) {
      const existing = await tx.sale.findUnique({
        where: {
          outletId_idempotencyKey: {
            outletId: outlet.id,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: saleInclude,
      });
      if (existing) return mapSale(existing);
    }

    const merchant = await tx.merchant.findUniqueOrThrow({
      where: { id: merchantId },
      select: { requireShift: true, timezone: true },
    });

    await assertWritable(merchantId);
    const { start: monthStart, end: monthEnd } = getMonthRange(
      merchant.timezone,
    );
    const currentMonthSales = await tx.sale.count({
      where: {
        merchantId,
        status: { notIn: ["VOID", "PENDING_PAYMENT"] },
        soldAt: { gte: monthStart, lt: monthEnd },
      },
    });
    await assertLimit(merchantId, "sale_monthly_limit", currentMonthSales, 1);

    const shift = await tx.shift.findFirst({
      where: { outletId: outlet.id, cashierUserId: userId, status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });
    if (merchant.requireShift && !shift) {
      throw new AppError(
        "SHIFT_REQUIRED",
        "Buka shift terlebih dahulu sebelum membuat transaksi",
        { httpStatus: 409 },
      );
    }

    const { calc, calcItems, saleTax } = await calculateSaleDraft(tx, {
      merchantId,
      outletId: outlet.id,
      input,
    });

    const hasDiscount =
      Boolean(input.discount) ||
      input.items.some((item) => Boolean(item.discount));
    if (hasDiscount && !params.canDiscount) {
      throw new AppError(
        "FORBIDDEN",
        "Anda tidak memiliki izin memberikan diskon",
        { httpStatus: 403 },
      );
    }

    const netBeforeSale = calc.items.reduce(
      (sum, item) => sum.plus(item.subtotal.minus(item.itemDiscountAmount)),
      new D(0),
    );
    checkDiscountLimit(
      input.discount,
      netBeforeSale,
      params.maxDiscountPercent,
    );
    for (let index = 0; index < input.items.length; index += 1) {
      const discount = input.items[index]?.discount;
      if (discount) {
        checkDiscountLimit(
          discount,
          calc.items[index]?.subtotal ?? new D(0),
          params.maxDiscountPercent,
        );
      }
    }

    const paymentMethodIds = [
      ...new Set(input.tenders.map((tender) => tender.paymentMethodId)),
    ];
    const paymentMethods = await tx.paymentMethod.findMany({
      where: {
        id: { in: paymentMethodIds },
        isActive: true,
        OR: [{ merchantId: null }, { merchantId }],
      },
    });
    const methodById = new Map(
      paymentMethods.map((method) => [method.id, method]),
    );
    if (methodById.size !== paymentMethodIds.length) {
      throw new AppError(
        "BAD_REQUEST",
        "Metode pembayaran tidak valid atau tidak aktif",
      );
    }

    let tenderCalc;
    try {
      tenderCalc = calculateTenders({
        total: calc.total,
        tenders: input.tenders.map((tender) => ({
          type: methodById.get(tender.paymentMethodId)!.type,
          amount: tender.amount,
          tenderedAmount: tender.tenderedAmount,
        })),
      });
    } catch (error) {
      throw toSaleAppError(error);
    }

    const customerId = input.customerId ?? null;
    const creditTotal = tenderCalc.creditTotal;
    let customer: { id: string; creditLimit: Prisma.Decimal } | null = null;

    if (creditTotal.gt(0)) {
      if (!customerId) {
        throw new AppError(
          "BAD_REQUEST",
          "Pelanggan wajib dipilih untuk penjualan kredit",
        );
      }
      customer = await tx.customer.findFirst({
        where: { id: customerId, merchantId, deletedAt: null },
        select: { id: true, creditLimit: true },
      });
      if (!customer) {
        throw new AppError("NOT_FOUND", "Pelanggan tidak ditemukan", {
          httpStatus: 404,
        });
      }
      if (customer.creditLimit.gt(0)) {
        const outstanding = await tx.debt.aggregate({
          where: {
            customerId: customer.id,
            merchantId,
            status: { in: ["OPEN", "PARTIAL"] },
          },
          _sum: { remainingAmount: true },
        });
        const totalDebt = (outstanding._sum.remainingAmount ?? new D(0)).plus(
          creditTotal,
        );
        if (totalDebt.gt(customer.creditLimit)) {
          throw new AppError(
            "CREDIT_LIMIT_EXCEEDED",
            "Total piutang melebihi batas kredit pelanggan",
            {
              httpStatus: 409,
              details: {
                creditLimit: customer.creditLimit.toString(),
                outstanding:
                  outstanding._sum.remainingAmount?.toString() ?? "0",
                requestedCredit: creditTotal.toString(),
              },
            },
          );
        }
      }
    } else if (customerId) {
      const exists = await tx.customer.findFirst({
        where: { id: customerId, merchantId, deletedAt: null },
        select: { id: true },
      });
      if (!exists) {
        throw new AppError("NOT_FOUND", "Pelanggan tidak ditemukan", {
          httpStatus: 404,
        });
      }
    }

    const dateKey = formatDateKey(new Date(), merchant.timezone);
    const receiptNo = await nextReceiptNo(tx, outlet, dateKey);

    const sale = await tx.sale.create({
      data: {
        merchantId,
        outletId: outlet.id,
        shiftId: shift?.id ?? null,
        cashierUserId: userId,
        customerId,
        receiptNo,
        status: tenderCalc.status,
        subtotal: calc.subtotal,
        itemDiscountTotal: calc.itemDiscountTotal,
        saleDiscountTotal: calc.saleDiscountTotal,
        discountTotal: calc.discountTotal,
        taxableAmount: calc.taxableAmount,
        taxTotal: calc.taxTotal,
        total: calc.total,
        paidTotal: tenderCalc.paidTotal,
        changeTotal: tenderCalc.changeTotal,
        notes: input.notes ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });

    const saleItems = await persistSaleItems(tx, {
      saleId: sale.id,
      calc,
      calcItems,
      saleTax,
      input,
    });

    for (let index = 0; index < input.tenders.length; index += 1) {
      const tender = input.tenders[index]!;
      const method = methodById.get(tender.paymentMethodId)!;
      const paymentCalc = tenderCalc.payments[index]!;
      const isCredit = method.type === "CREDIT";

      if (isCredit) continue;

      await tx.payment.create({
        data: {
          merchantId,
          outletId: outlet.id,
          saleId: sale.id,
          shiftId: shift?.id ?? null,
          paymentMethodId: method.id,
          direction: "PAYMENT",
          amount: paymentCalc.appliedAmount,
          tenderedAmount: paymentCalc.tenderedAmount,
          changeAmount: paymentCalc.changeAmount,
          referenceNo: tender.referenceNo ?? null,
          status: "COMPLETED",
        },
      });

      if (method.type === "CASH" && shift && paymentCalc.appliedAmount.gt(0)) {
        await tx.cashMovement.create({
          data: {
            merchantId,
            outletId: outlet.id,
            shiftId: shift.id,
            type: "CASH_SALE",
            amount: paymentCalc.appliedAmount,
            referenceType: "SALE",
            referenceId: sale.id,
            notes: `Penjualan ${receiptNo}`,
            createdByUserId: userId,
          },
        });
      }
    }

    if (creditTotal.gt(0) && customer) {
      await tx.debt.create({
        data: {
          merchantId,
          outletId: outlet.id,
          saleId: sale.id,
          customerId: customer.id,
          originalAmount: creditTotal,
          paidAmount: "0",
          remainingAmount: creditTotal,
          status: "OPEN",
        },
      });
    }

    const stockLines = saleItems
      .filter(({ productInfo }) => productInfo.product.trackStock)
      .map(({ itemCalc, productInfo }) => ({
        productId: productInfo.product.id,
        qty: itemCalc.qty.toString(),
        unitCost: productInfo.unitCost,
      }));
    if (stockLines.length > 0) {
      await consumeStockForSale(tx, {
        merchantId,
        outletId: outlet.id,
        userId,
        saleId: sale.id,
        items: stockLines,
      });
      await notifyLowStockIfNeeded(tx, {
        merchantId,
        outletId: outlet.id,
        productIds: stockLines.map((line) => line.productId),
      });
    }

    await tx.usageEvent.create({
      data: {
        merchantId,
        featureCode: "sale_monthly_limit",
        quantity: 1,
        referenceType: "SALE",
        referenceId: sale.id,
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: outlet.id,
      type: "SALE_CREATED",
      description: `Penjualan ${receiptNo} dibuat`,
      actorUserId: userId,
      saleId: sale.id,
      customerId,
      metadata: { total: calc.total.toString() },
    });
    await recordAudit(tx, {
      merchantId,
      outletId: outlet.id,
      actorUserId: userId,
      action: "sale.created",
      entityType: "Sale",
      entityId: sale.id,
      afterData: {
        receiptNo,
        total: calc.total.toString(),
        status: tenderCalc.status,
      },
      headers,
    });

    const created = await findSaleById(tx, merchantId, sale.id);
    return mapSale(created!);
  });
}

type PendingSaleForVoid = {
  id: string;
  merchantId: string;
  outletId: string;
  cashierUserId: string;
  receiptNo: string;
  items: Array<{
    productId: string;
    qty: Prisma.Decimal;
    unitCost: Prisma.Decimal;
  }>;
};

async function voidPendingSaleTx(
  tx: TransactionClient,
  params: {
    sale: PendingSaleForVoid;
    reason: string;
    userId: string | null;
    headers?: Headers | null;
    paymentStatus: "FAILED" | "VOIDED";
    auditAction: string;
    providerPaymentId?: string | null;
    gatewayPayload?: Prisma.InputJsonValue;
  },
) {
  const productIds = [
    ...new Set(params.sale.items.map((item) => item.productId)),
  ];
  const products = await tx.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, trackStock: true },
  });
  const trackStock = new Map(
    products.map((product) => [product.id, product.trackStock]),
  );
  const stockLines = params.sale.items
    .filter((item) => trackStock.get(item.productId))
    .map((item) => ({
      productId: item.productId,
      qty: item.qty.toString(),
      unitCost: item.unitCost.toString(),
    }));

  if (stockLines.length > 0) {
    await restockForSale(tx, {
      merchantId: params.sale.merchantId,
      outletId: params.sale.outletId,
      userId: params.userId ?? params.sale.cashierUserId,
      referenceId: params.sale.id,
      movementType: "SALE_VOID",
      items: stockLines,
    });
  }

  await tx.payment.updateMany({
    where: { saleId: params.sale.id, status: "PENDING" },
    data: {
      status: params.paymentStatus,
      ...(params.providerPaymentId
        ? { providerPaymentId: params.providerPaymentId }
        : {}),
      ...(params.gatewayPayload
        ? { gatewayPayload: params.gatewayPayload }
        : {}),
    },
  });

  await tx.sale.update({
    where: { id: params.sale.id },
    data: {
      status: "VOID",
      voidedAt: new Date(),
      voidedByUserId: params.userId ?? null,
      voidReason: params.reason,
    },
  });

  await recordActivity(tx, {
    merchantId: params.sale.merchantId,
    outletId: params.sale.outletId,
    type: "SALE_VOIDED",
    description: `Penjualan ${params.sale.receiptNo} dibatalkan: ${params.reason}`,
    actorUserId: params.userId ?? params.sale.cashierUserId,
    saleId: params.sale.id,
    metadata: { reason: params.reason },
  });
  await recordAudit(tx, {
    merchantId: params.sale.merchantId,
    outletId: params.sale.outletId,
    actorUserId: params.userId ?? params.sale.cashierUserId,
    action: params.auditAction,
    entityType: "Sale",
    entityId: params.sale.id,
    beforeData: { status: "PENDING_PAYMENT" },
    afterData: { status: "VOID", reason: params.reason },
    headers: params.headers ?? null,
  });
}

export async function createMidtransQrisSale(params: {
  merchantId: string;
  outlet: { id: string; code: string };
  userId: string;
  canDiscount: boolean;
  maxDiscountPercent: number | null;
  headers: Headers;
  input: MidtransQrisSaleInput;
}) {
  const { merchantId, outlet, userId, headers, input } = params;
  const gateway = await getActiveMerchantGatewayConfig(merchantId);
  if (!gateway) {
    throw new AppError(
      "BAD_REQUEST",
      "Midtrans QRIS belum dikonfigurasi atau tidak aktif untuk merchant ini",
    );
  }

  const methods = await db.paymentMethod.findMany({
    where: {
      code: "QRIS",
      isActive: true,
      OR: [{ merchantId: null }, { merchantId }],
    },
  });
  const qrisMethod =
    methods.find((method) => method.merchantId === merchantId) ?? methods[0];
  if (!qrisMethod) {
    throw new AppError(
      "BAD_REQUEST",
      "Metode pembayaran QRIS tidak ditemukan atau tidak aktif",
    );
  }

  const created = await withTransaction(async (tx) => {
    const merchant = await tx.merchant.findUniqueOrThrow({
      where: { id: merchantId },
      select: { requireShift: true, timezone: true },
    });

    await assertWritable(merchantId);
    const { start: monthStart, end: monthEnd } = getMonthRange(
      merchant.timezone,
    );
    const currentMonthSales = await tx.sale.count({
      where: {
        merchantId,
        status: { notIn: ["VOID", "PENDING_PAYMENT"] },
        soldAt: { gte: monthStart, lt: monthEnd },
      },
    });
    await assertLimit(merchantId, "sale_monthly_limit", currentMonthSales, 1);

    const shift = await tx.shift.findFirst({
      where: { outletId: outlet.id, cashierUserId: userId, status: "OPEN" },
      orderBy: { openedAt: "desc" },
    });
    if (merchant.requireShift && !shift) {
      throw new AppError(
        "SHIFT_REQUIRED",
        "Buka shift terlebih dahulu sebelum membuat transaksi",
        { httpStatus: 409 },
      );
    }

    const { calc, calcItems, saleTax } = await calculateSaleDraft(tx, {
      merchantId,
      outletId: outlet.id,
      input,
    });

    const hasDiscount =
      Boolean(input.discount) ||
      input.items.some((item) => Boolean(item.discount));
    if (hasDiscount && !params.canDiscount) {
      throw new AppError(
        "FORBIDDEN",
        "Anda tidak memiliki izin memberikan diskon",
        { httpStatus: 403 },
      );
    }
    const netBeforeSale = calc.items.reduce(
      (sum, item) => sum.plus(item.subtotal.minus(item.itemDiscountAmount)),
      new D(0),
    );
    checkDiscountLimit(
      input.discount,
      netBeforeSale,
      params.maxDiscountPercent,
    );
    for (let index = 0; index < input.items.length; index += 1) {
      const discount = input.items[index]?.discount;
      if (discount) {
        checkDiscountLimit(
          discount,
          calc.items[index]?.subtotal ?? new D(0),
          params.maxDiscountPercent,
        );
      }
    }

    if (input.customerId) {
      const customer = await tx.customer.findFirst({
        where: {
          id: input.customerId,
          merchantId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!customer) {
        throw new AppError("NOT_FOUND", "Pelanggan tidak ditemukan", {
          httpStatus: 404,
        });
      }
    }

    const saleId = crypto.randomUUID();
    const dateKey = formatDateKey(new Date(), merchant.timezone);
    const receiptNo = await nextReceiptNo(tx, outlet, dateKey);

    await tx.sale.create({
      data: {
        id: saleId,
        merchantId,
        outletId: outlet.id,
        shiftId: shift?.id ?? null,
        cashierUserId: userId,
        customerId: input.customerId ?? null,
        receiptNo,
        status: "PENDING_PAYMENT",
        subtotal: calc.subtotal,
        itemDiscountTotal: calc.itemDiscountTotal,
        saleDiscountTotal: calc.saleDiscountTotal,
        discountTotal: calc.discountTotal,
        taxableAmount: calc.taxableAmount,
        taxTotal: calc.taxTotal,
        total: calc.total,
        paidTotal: "0",
        changeTotal: "0",
        notes: input.notes ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });

    const saleItems = await persistSaleItems(tx, {
      saleId,
      calc,
      calcItems,
      saleTax,
      input,
    });

    const stockLines = saleItems
      .filter(({ productInfo }) => productInfo.product.trackStock)
      .map(({ itemCalc, productInfo }) => ({
        productId: productInfo.product.id,
        qty: itemCalc.qty.toString(),
        unitCost: productInfo.unitCost,
      }));
    if (stockLines.length > 0) {
      await consumeStockForSale(tx, {
        merchantId,
        outletId: outlet.id,
        userId,
        saleId,
        items: stockLines,
      });
      await notifyLowStockIfNeeded(tx, {
        merchantId,
        outletId: outlet.id,
        productIds: stockLines.map((line) => line.productId),
      });
    }

    const payment = await tx.payment.create({
      data: {
        merchantId,
        outletId: outlet.id,
        saleId,
        shiftId: shift?.id ?? null,
        paymentMethodId: qrisMethod.id,
        direction: "PAYMENT",
        amount: calc.total,
        status: "PENDING",
        provider: "MIDTRANS",
        providerOrderId: `POS-${saleId}`,
      },
    });

    await recordAudit(tx, {
      merchantId,
      outletId: outlet.id,
      actorUserId: userId,
      action: "sale.midtrans_pending",
      entityType: "Sale",
      entityId: saleId,
      afterData: {
        receiptNo,
        total: calc.total.toString(),
        providerOrderId: `POS-${saleId}`,
      },
      headers,
    });

    return {
      saleId,
      receiptNo,
      total: calc.total.toString(),
      paymentId: payment.id,
    };
  });

  const orderId = `POS-${created.saleId}`;
  try {
    const charge = await createMidtransQrisCharge({
      serverKey: gateway.serverKey,
      isProduction: gateway.isProduction,
      orderId,
      amount: created.total,
      expiresMinutes: 15,
    });

    await db.payment.update({
      where: { id: created.paymentId },
      data: {
        providerPaymentId: charge.providerPaymentId,
        qrUrl: charge.qrUrl,
        expiresAt: charge.expiresAt,
        gatewayPayload: charge.raw,
      },
    });

    return {
      saleId: created.saleId,
      receiptNo: created.receiptNo,
      total: created.total,
      qrUrl: charge.qrUrl,
      expiresAt: charge.expiresAt,
      paymentId: created.paymentId,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Gagal membuat QR Midtrans";
    await withTransaction(async (tx) => {
      const sale = await tx.sale.findUnique({
        where: { id: created.saleId },
        include: { items: true },
      });
      if (sale?.status === "PENDING_PAYMENT") {
        await voidPendingSaleTx(tx, {
          sale,
          reason: "Gagal membuat QR Midtrans",
          userId,
          headers,
          paymentStatus: "FAILED",
          auditAction: "sale.midtrans_charge_failed",
        });
      }
    });
    throw new AppError("BAD_REQUEST", message);
  }
}

export async function cancelPendingMidtransPayment(params: {
  merchantId: string;
  outletId: string;
  saleId: string;
  userId: string;
  headers: Headers;
}) {
  return withTransaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: {
        id: params.saleId,
        merchantId: params.merchantId,
        outletId: params.outletId,
      },
      include: { items: true },
    });
    if (!sale) {
      throw new AppError("NOT_FOUND", "Penjualan tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (sale.status === "VOID") return { id: sale.id, status: "VOID" };
    if (sale.status !== "PENDING_PAYMENT") {
      throw new AppError(
        "CONFLICT",
        "Penjualan tidak dalam status menunggu pembayaran",
        { httpStatus: 409 },
      );
    }
    await voidPendingSaleTx(tx, {
      sale,
      reason: "Dibatalkan kasir",
      userId: params.userId,
      headers: params.headers,
      paymentStatus: "VOIDED",
      auditAction: "sale.pending_cancelled",
    });
    return { id: sale.id, status: "VOID" };
  });
}

export async function applyPosMidtransEvent(event: MidtransPosWebhookEvent) {
  const provider = "MIDTRANS";
  return withTransaction(async (tx) => {
    const existing = await tx.paymentWebhookEvent.findUnique({
      where: {
        provider_providerEventId: {
          provider,
          providerEventId: event.eventId,
        },
      },
    });
    if (existing) return { duplicate: true, processed: true };

    const record = await tx.paymentWebhookEvent.create({
      data: {
        provider,
        providerEventId: event.eventId,
        eventType: event.type,
        payload: event.raw as Prisma.InputJsonValue,
      },
    });

    try {
      const payment = await tx.payment.findFirst({
        where: { provider, providerOrderId: event.providerOrderId },
        include: { sale: { include: { items: true } } },
      });
      if (!payment) {
        throw new Error(`Pembayaran ${event.providerOrderId} tidak ditemukan`);
      }
      const sale = payment.sale;

      if (event.type === "payment.pending") {
        if (payment.status === "PENDING") {
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              providerPaymentId: event.providerPaymentId,
              gatewayPayload: event.raw as Prisma.InputJsonValue,
            },
          });
        }
      } else if (event.type === "payment.paid") {
        const amount = event.amount ? new D(event.amount) : sale.total;
        if (amount.lt(sale.total)) {
          throw new Error("Nominal pembayaran kurang dari total tagihan");
        }
        if (sale.status === "PENDING_PAYMENT") {
          const paidAt = event.paidAt ?? new Date();
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: "COMPLETED",
              paidAt,
              providerPaymentId: event.providerPaymentId,
              amount: sale.total,
              gatewayPayload: event.raw as Prisma.InputJsonValue,
            },
          });
          await tx.sale.update({
            where: { id: sale.id },
            data: { status: "PAID", paidTotal: sale.total, changeTotal: "0" },
          });
          await tx.usageEvent.create({
            data: {
              merchantId: sale.merchantId,
              featureCode: "sale_monthly_limit",
              quantity: 1,
              referenceType: "SALE",
              referenceId: sale.id,
            },
          });
          await recordActivity(tx, {
            merchantId: sale.merchantId,
            outletId: sale.outletId,
            type: "SALE_CREATED",
            description: `Penjualan ${sale.receiptNo} dibayar via Midtrans QRIS`,
            actorUserId: sale.cashierUserId,
            saleId: sale.id,
            customerId: sale.customerId,
            metadata: { total: sale.total.toString() },
          });
          await recordAudit(tx, {
            merchantId: sale.merchantId,
            outletId: sale.outletId,
            actorUserId: sale.cashierUserId,
            action: "sale.midtrans_paid",
            entityType: "Sale",
            entityId: sale.id,
            beforeData: { status: "PENDING_PAYMENT" },
            afterData: {
              status: "PAID",
              providerPaymentId: event.providerPaymentId,
            },
            headers: null,
          });
          await createNotification(tx, {
            merchantId: sale.merchantId,
            userId: null,
            type: "PAYMENT_RECEIVED",
            title: "Pembayaran QRIS diterima",
            body: `Pembayaran ${sale.receiptNo} sebesar ${sale.total.toString()} telah diterima.`,
          });
        } else if (sale.status !== "PAID") {
          throw new Error(
            `Penjualan berstatus ${sale.status} tidak dapat dibayar`,
          );
        }
      } else if (
        event.type === "payment.failed" ||
        event.type === "payment.expired"
      ) {
        if (sale.status === "PENDING_PAYMENT") {
          await voidPendingSaleTx(tx, {
            sale,
            reason:
              event.type === "payment.expired"
                ? "Pembayaran QRIS kedaluwarsa"
                : "Pembayaran QRIS gagal",
            userId: null,
            headers: null,
            paymentStatus: "FAILED",
            auditAction: "sale.midtrans_failed",
            providerPaymentId: event.providerPaymentId,
            gatewayPayload: event.raw as Prisma.InputJsonValue,
          });
        } else if (payment.status === "PENDING") {
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: "FAILED",
              providerPaymentId: event.providerPaymentId,
              gatewayPayload: event.raw as Prisma.InputJsonValue,
            },
          });
        }
      }

      await tx.paymentWebhookEvent.update({
        where: { id: record.id },
        data: { processedAt: new Date() },
      });
      return { duplicate: false, processed: true };
    } catch (error) {
      await tx.paymentWebhookEvent.update({
        where: { id: record.id },
        data: {
          error: error instanceof Error ? error.message : "Unknown error",
        },
      });
      throw error;
    }
  });
}

export async function getPaymentStatus(params: {
  merchantId: string;
  saleId: string;
  allowedOutletIds: string[] | null;
}) {
  const load = () =>
    db.sale.findFirst({
      where: { id: params.saleId, merchantId: params.merchantId },
      include: {
        payments: {
          where: { provider: "MIDTRANS" },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

  let sale = await load();
  if (!sale) {
    throw new AppError("NOT_FOUND", "Penjualan tidak ditemukan", {
      httpStatus: 404,
    });
  }
  if (
    params.allowedOutletIds !== null &&
    !params.allowedOutletIds.includes(sale.outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }

  let payment = sale.payments[0];

  if (sale.status === "PENDING_PAYMENT" && payment?.status === "PENDING") {
    if (payment.expiresAt && payment.expiresAt < new Date()) {
      await withTransaction(async (tx) => {
        const current = await tx.sale.findUnique({
          where: { id: sale!.id },
          include: { items: true },
        });
        if (current?.status === "PENDING_PAYMENT") {
          await voidPendingSaleTx(tx, {
            sale: current,
            reason: "Pembayaran QRIS kedaluwarsa",
            userId: null,
            headers: null,
            paymentStatus: "FAILED",
            auditAction: "sale.midtrans_expired",
          });
        }
      });
    } else if (payment.providerOrderId) {
      try {
        const gateway = await getActiveMerchantGatewayConfig(params.merchantId);
        if (gateway) {
          const statusData = await getMidtransPosStatus({
            serverKey: gateway.serverKey,
            isProduction: gateway.isProduction,
            orderId: payment.providerOrderId,
          });
          const transactionStatus = statusData.transaction_status ?? "unknown";
          const type = mapMidtransPosStatus(transactionStatus);
          if (type && type !== "payment.pending") {
            const providerPaymentId =
              statusData.transaction_id ??
              payment.providerPaymentId ??
              payment.providerOrderId;
            await applyPosMidtransEvent({
              eventId: `${providerPaymentId}:${transactionStatus}`,
              type,
              providerPaymentId,
              providerOrderId: payment.providerOrderId,
              amount: statusData.gross_amount,
              paidAt: statusData.settlement_time
                ? new Date(statusData.settlement_time)
                : statusData.transaction_time
                  ? new Date(statusData.transaction_time)
                  : undefined,
              raw: statusData,
            });
          }
        }
      } catch (error) {
        logger.warn(
          { err: error, saleId: sale.id },
          "Gagal sinkronisasi status Midtrans POS",
        );
      }
    }

    const refreshed = await load();
    if (refreshed) {
      sale = refreshed;
      payment = refreshed.payments[0];
    }
  }

  return {
    saleId: sale.id,
    receiptNo: sale.receiptNo,
    saleStatus: sale.status,
    total: sale.total.toString(),
    paidTotal: sale.paidTotal.toString(),
    changeTotal: sale.changeTotal.toString(),
    paymentStatus: payment?.status ?? null,
    qrUrl: payment?.qrUrl ?? null,
    expiresAt: payment?.expiresAt ?? null,
    providerOrderId: payment?.providerOrderId ?? null,
    providerPaymentId: payment?.providerPaymentId ?? null,
  };
}

export async function listSales(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: ListSalesInput;
}) {
  const { merchantId, allowedOutletIds, input } = params;

  if (
    input.outletId &&
    allowedOutletIds !== null &&
    !allowedOutletIds.includes(input.outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }

  const where: Prisma.SaleWhereInput = {
    merchantId,
    ...(input.outletId
      ? { outletId: input.outletId }
      : allowedOutletIds !== null
        ? { outletId: { in: allowedOutletIds } }
        : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.customerId ? { customerId: input.customerId } : {}),
    ...(input.search
      ? { receiptNo: { contains: input.search, mode: "insensitive" } }
      : {}),
    ...(input.dateFrom || input.dateTo
      ? {
          soldAt: {
            ...(input.dateFrom ? { gte: new Date(input.dateFrom) } : {}),
            ...(input.dateTo ? { lte: new Date(input.dateTo) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.sale.findMany({
      where,
      include: saleInclude,
      orderBy: { soldAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.sale.count({ where }),
  ]);

  return {
    items: items.map(mapSale),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getSale(params: {
  merchantId: string;
  saleId: string;
  allowedOutletIds: string[] | null;
}) {
  const sale = await findSaleById(db, params.merchantId, params.saleId);
  if (!sale) {
    throw new AppError("NOT_FOUND", "Penjualan tidak ditemukan", {
      httpStatus: 404,
    });
  }
  if (
    params.allowedOutletIds !== null &&
    !params.allowedOutletIds.includes(sale.outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }
  return mapSale(sale);
}

export async function getReceipt(params: {
  saleId: string;
  memberships: MembershipContext[];
}) {
  const sale = await db.sale.findUnique({
    where: { id: params.saleId },
    include: saleInclude,
  });
  if (!sale) {
    throw new AppError("NOT_FOUND", "Penjualan tidak ditemukan", {
      httpStatus: 404,
    });
  }
  const merchantMemberships = params.memberships.filter(
    (membership) => membership.merchantId === sale.merchantId,
  );
  if (merchantMemberships.length === 0) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke penjualan ini", {
      httpStatus: 403,
    });
  }
  const allowedOutletIds = getAccessibleOutletIds(
    params.memberships,
    sale.merchantId,
  );
  if (allowedOutletIds !== null && !allowedOutletIds.includes(sale.outletId)) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }

  const [merchant, outlet] = await Promise.all([
    db.merchant.findUnique({
      where: { id: sale.merchantId },
      select: {
        name: true,
        address: true,
        phone: true,
        timezone: true,
        receiptFooter: true,
      },
    }),
    db.outlet.findUnique({
      where: { id: sale.outletId },
      select: { name: true, code: true, address: true, phone: true },
    }),
  ]);

  return {
    sale: mapSale(sale),
    merchant,
    outlet,
  };
}

async function findOpenShiftForOutlet(tx: TransactionClient, outletId: string) {
  return tx.shift.findFirst({
    where: { outletId, status: "OPEN" },
    orderBy: { openedAt: "desc" },
  });
}

export async function voidSale(params: {
  merchantId: string;
  saleId: string;
  reason: string;
  userId: string;
  headers: Headers;
}) {
  const { merchantId, saleId, reason, userId, headers } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const sale = await tx.sale.findFirst({
      where: { id: saleId, merchantId },
      include: {
        items: true,
        refunds: { select: { id: true } },
        payments: true,
        debt: true,
      },
    });
    if (!sale) {
      throw new AppError("NOT_FOUND", "Penjualan tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (sale.status === "VOID") {
      throw new AppError("CONFLICT", "Penjualan sudah di-void", {
        httpStatus: 409,
      });
    }
    if (sale.refunds.length > 0) {
      throw new AppError(
        "CONFLICT",
        "Penjualan yang sudah direfund tidak dapat di-void",
        { httpStatus: 409 },
      );
    }

    const productIds = [...new Set(sale.items.map((item) => item.productId))];
    const products = await tx.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, trackStock: true },
    });
    const trackStock = new Map(products.map((p) => [p.id, p.trackStock]));

    const stockLines = sale.items
      .filter((item) => trackStock.get(item.productId))
      .map((item) => ({
        productId: item.productId,
        qty: item.qty.toString(),
        unitCost: item.unitCost.toString(),
      }));
    if (stockLines.length > 0) {
      await restockForSale(tx, {
        merchantId,
        outletId: sale.outletId,
        userId,
        referenceId: sale.id,
        movementType: "SALE_VOID",
        items: stockLines,
      });
    }

    await tx.payment.updateMany({
      where: { saleId: sale.id, direction: "PAYMENT" },
      data: { status: "VOIDED" },
    });

    if (sale.debt) {
      await tx.debt.update({
        where: { id: sale.debt.id },
        data: { status: "VOID", remainingAmount: "0" },
      });
    }

    const cashPayments = await tx.payment.findMany({
      where: {
        saleId: sale.id,
        direction: "PAYMENT",
        paymentMethod: { type: "CASH" },
      },
      select: { amount: true },
    });
    const cashTotal = cashPayments.reduce(
      (sum, payment) => sum.plus(payment.amount),
      new D(0),
    );
    if (cashTotal.gt(0)) {
      const shift =
        (sale.shiftId
          ? await tx.shift.findFirst({
              where: { id: sale.shiftId, status: "OPEN" },
            })
          : null) ?? (await findOpenShiftForOutlet(tx, sale.outletId));
      if (shift) {
        await tx.cashMovement.create({
          data: {
            merchantId,
            outletId: sale.outletId,
            shiftId: shift.id,
            type: "CASH_REFUND",
            amount: cashTotal.negated(),
            referenceType: "SALE_VOID",
            referenceId: sale.id,
            notes: `Void ${sale.receiptNo}`,
            createdByUserId: userId,
          },
        });
      }
    }

    await tx.sale.update({
      where: { id: sale.id },
      data: {
        status: "VOID",
        voidedAt: new Date(),
        voidedByUserId: userId,
        voidReason: reason,
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: sale.outletId,
      type: "SALE_VOIDED",
      description: `Penjualan ${sale.receiptNo} di-void`,
      actorUserId: userId,
      saleId: sale.id,
      metadata: { reason },
    });
    await recordAudit(tx, {
      merchantId,
      outletId: sale.outletId,
      actorUserId: userId,
      action: "sale.voided",
      entityType: "Sale",
      entityId: sale.id,
      beforeData: { status: sale.status },
      afterData: { status: "VOID", reason },
      headers,
    });

    return { id: sale.id };
  });
}

export async function refundSale(params: {
  merchantId: string;
  outletId: string;
  userId: string;
  headers: Headers;
  input: RefundSaleInput;
}) {
  const { merchantId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    if (input.idempotencyKey) {
      const existing = await tx.refund.findUnique({
        where: {
          outletId_idempotencyKey: {
            outletId: input.outletId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: { items: true },
      });
      if (existing) {
        return {
          id: existing.id,
          refundNo: existing.refundNo,
          type: existing.type,
          total: existing.total.toString(),
          taxTotal: existing.taxTotal.toString(),
        };
      }
    }

    const sale = await tx.sale.findFirst({
      where: { id: input.saleId, merchantId },
      include: { items: true },
    });
    if (!sale) {
      throw new AppError("NOT_FOUND", "Penjualan tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (sale.status === "VOID") {
      throw new AppError("CONFLICT", "Penjualan sudah di-void", {
        httpStatus: 409,
      });
    }
    if (sale.status === "REFUNDED") {
      throw new AppError("CONFLICT", "Penjualan sudah direfund penuh", {
        httpStatus: 409,
      });
    }
    if (sale.status === "PENDING_PAYMENT") {
      throw new AppError("CONFLICT", "Penjualan belum dibayar", {
        httpStatus: 409,
      });
    }
    if (sale.outletId !== input.outletId) {
      throw new AppError("BAD_REQUEST", "Outlet tidak sesuai dengan penjualan");
    }

    const itemById = new Map(sale.items.map((item) => [item.id, item]));
    const refundInputs = input.items.map((refundItem) => {
      const saleItem = itemById.get(refundItem.saleItemId);
      if (!saleItem) {
        throw new AppError("NOT_FOUND", "Item penjualan tidak ditemukan", {
          httpStatus: 404,
        });
      }
      const remaining = new D(saleItem.qty).minus(saleItem.refundedQty);
      if (toDecimal(refundItem.qty).gt(remaining)) {
        throw new AppError(
          "REFUND_QTY_EXCEEDED",
          `Qty refund melebihi sisa qty terjual untuk ${saleItem.productNameSnapshot}`,
          {
            httpStatus: 409,
            details: {
              saleItemId: saleItem.id,
              remainingQty: remaining.toString(),
              requestedQty: refundItem.qty,
            },
          },
        );
      }
      return {
        saleItem,
        refundQty: refundItem.qty,
      };
    });

    let refundCalc;
    try {
      refundCalc = calculateRefund(
        refundInputs.map((entry) => ({
          qty: entry.saleItem.qty.toString(),
          refundQty: entry.refundQty,
          lineTotal: entry.saleItem.lineTotal.toString(),
          taxTotal: entry.saleItem.taxTotal.toString(),
        })),
      );
    } catch (error) {
      throw toSaleAppError(error);
    }

    const method = await tx.paymentMethod.findFirst({
      where: {
        id: input.paymentMethodId,
        isActive: true,
        OR: [{ merchantId: null }, { merchantId }],
      },
    });
    if (!method) {
      throw new AppError("NOT_FOUND", "Metode pembayaran tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const openShift = sale.shiftId
      ? await tx.shift.findFirst({
          where: { id: sale.shiftId, status: "OPEN" },
        })
      : null;

    const dateKey = formatDateKey(new Date(), "UTC");
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`refund:${input.outletId}:${dateKey}`}))`;
    const lastRefund = await tx.refund.findFirst({
      where: {
        outletId: input.outletId,
        refundNo: { startsWith: `RF/${dateKey}/` },
      },
      orderBy: { refundNo: "desc" },
      select: { refundNo: true },
    });
    const lastSeq = lastRefund
      ? Number(lastRefund.refundNo.split("/").pop()) || 0
      : 0;
    const refundNo = `RF/${dateKey}/${String(lastSeq + 1).padStart(4, "0")}`;

    const allItemsRefunded = sale.items.every((item) => {
      const requested = refundInputs
        .filter((entry) => entry.saleItem.id === item.id)
        .reduce((sum, entry) => sum.plus(entry.refundQty), new D(0));
      return item.refundedQty.plus(requested).gte(item.qty);
    });

    const refund = await tx.refund.create({
      data: {
        merchantId,
        outletId: input.outletId,
        saleId: sale.id,
        refundNo,
        type: allItemsRefunded ? "FULL" : "PARTIAL",
        reason: input.reason,
        subtotal: refundCalc.subtotal,
        taxTotal: refundCalc.taxTotal,
        total: refundCalc.total,
        restock: input.restock,
        requestedByUserId: userId,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });

    for (let index = 0; index < refundInputs.length; index += 1) {
      const entry = refundInputs[index]!;
      const itemCalc = refundCalc.items[index]!;
      await tx.refundItem.create({
        data: {
          refundId: refund.id,
          saleItemId: entry.saleItem.id,
          productId: entry.saleItem.productId,
          qty: entry.refundQty,
          unitPrice: entry.saleItem.unitPrice,
          amount: itemCalc.amount,
        },
      });
      await tx.saleItem.update({
        where: { id: entry.saleItem.id },
        data: { refundedQty: { increment: entry.refundQty } },
      });
    }

    if (input.restock) {
      const productIds = [
        ...new Set(refundInputs.map((entry) => entry.saleItem.productId)),
      ];
      const products = await tx.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true, trackStock: true },
      });
      const trackStock = new Map(products.map((p) => [p.id, p.trackStock]));
      const stockLines = refundInputs
        .filter((entry) => trackStock.get(entry.saleItem.productId))
        .map((entry) => ({
          productId: entry.saleItem.productId,
          qty: entry.refundQty,
          unitCost: entry.saleItem.unitCost.toString(),
        }));
      if (stockLines.length > 0) {
        await restockForSale(tx, {
          merchantId,
          outletId: input.outletId,
          userId,
          referenceId: refund.id,
          movementType: "SALE_REFUND",
          items: stockLines,
        });
      }
    }

    await tx.payment.create({
      data: {
        merchantId,
        outletId: input.outletId,
        saleId: sale.id,
        shiftId: openShift?.id ?? null,
        paymentMethodId: method.id,
        direction: "REFUND",
        amount: refundCalc.total,
        referenceNo: input.referenceNo ?? null,
        status: "COMPLETED",
      },
    });

    if (method.type === "CASH" && openShift && refundCalc.total.gt(0)) {
      await tx.cashMovement.create({
        data: {
          merchantId,
          outletId: input.outletId,
          shiftId: openShift.id,
          type: "CASH_REFUND",
          amount: refundCalc.total.negated(),
          referenceType: "REFUND",
          referenceId: refund.id,
          notes: `Refund ${refundNo}`,
          createdByUserId: userId,
        },
      });
    }

    await tx.sale.update({
      where: { id: sale.id },
      data: {
        status: allItemsRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED",
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: input.outletId,
      type: "SALE_REFUNDED",
      description: `Refund ${refundNo} untuk ${sale.receiptNo}`,
      actorUserId: userId,
      saleId: sale.id,
      metadata: { total: refundCalc.total.toString(), reason: input.reason },
    });
    await recordAudit(tx, {
      merchantId,
      outletId: input.outletId,
      actorUserId: userId,
      action: "sale.refunded",
      entityType: "Refund",
      entityId: refund.id,
      afterData: {
        refundNo,
        total: refundCalc.total.toString(),
        type: allItemsRefunded ? "FULL" : "PARTIAL",
      },
      headers,
    });

    return {
      id: refund.id,
      refundNo,
      type: allItemsRefunded ? "FULL" : "PARTIAL",
      total: refundCalc.total.toString(),
      taxTotal: refundCalc.taxTotal.toString(),
    };
  });
}
