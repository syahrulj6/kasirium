import { Prisma } from "~/generated/prisma/client";
import { toCsv } from "~/lib/csv";
import { db } from "~/server/db";
import { AppError } from "~/server/errors";

const D = Prisma.Decimal;
const EXCLUDED_STATUSES: Array<"VOID" | "REFUNDED" | "PENDING_PAYMENT"> = [
  "VOID",
  "REFUNDED",
  "PENDING_PAYMENT",
];

type RangeInput = { outletId?: string; dateFrom?: string; dateTo?: string };

function buildDateWhere(input: {
  dateFrom?: string;
  dateTo?: string;
}): { gte?: Date; lte?: Date } | undefined {
  if (!input.dateFrom && !input.dateTo) return undefined;
  const filter: { gte?: Date; lte?: Date } = {};
  if (input.dateFrom) {
    const from = new Date(input.dateFrom);
    if (Number.isNaN(from.getTime())) {
      throw new AppError("BAD_REQUEST", "Tanggal mulai tidak valid");
    }
    filter.gte = from;
  }
  if (input.dateTo) {
    const to = new Date(input.dateTo);
    if (Number.isNaN(to.getTime())) {
      throw new AppError("BAD_REQUEST", "Tanggal akhir tidak valid");
    }
    filter.lte = to;
  }
  return filter;
}

function resolveOutletFilter(input: {
  outletId?: string;
  allowedOutletIds: string[] | null;
}): string | { in: string[] } | undefined {
  if (input.outletId) {
    if (
      input.allowedOutletIds !== null &&
      !input.allowedOutletIds.includes(input.outletId)
    ) {
      throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
        httpStatus: 403,
      });
    }
    return input.outletId;
  }
  return input.allowedOutletIds !== null
    ? { in: input.allowedOutletIds }
    : undefined;
}

export async function getSalesSummary(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: RangeInput;
}) {
  const outletFilter = resolveOutletFilter(params);
  const dateWhere = buildDateWhere(params.input);

  const salesWhere: Prisma.SaleWhereInput = {
    merchantId: params.merchantId,
    ...(outletFilter ? { outletId: outletFilter } : {}),
    ...(dateWhere ? { soldAt: dateWhere } : {}),
    status: { notIn: EXCLUDED_STATUSES },
  };

  const refundWhere: Prisma.RefundWhereInput = {
    merchantId: params.merchantId,
    ...(outletFilter ? { outletId: outletFilter } : {}),
    ...(dateWhere ? { refundedAt: dateWhere } : {}),
  };

  const [sales, refunds] = await Promise.all([
    db.sale.groupBy({
      by: ["status"],
      where: salesWhere,
      _count: { _all: true },
      _sum: {
        subtotal: true,
        discountTotal: true,
        taxTotal: true,
        total: true,
        paidTotal: true,
      },
    }),
    db.refund.aggregate({
      where: refundWhere,
      _sum: { total: true, taxTotal: true },
      _count: { _all: true },
    }),
  ]);

  const sum = (
    key: "subtotal" | "discountTotal" | "taxTotal" | "total" | "paidTotal",
  ) =>
    sales.reduce(
      (total, row) => total.plus(row._sum[key] ?? new D(0)),
      new D(0),
    );
  const count = sales.reduce((total, row) => total + row._count._all, 0);
  const grossTotal = sum("total");
  const refundTotal = refunds._sum?.total ?? new D(0);
  const netRevenue = grossTotal.minus(refundTotal);
  const average = count > 0 ? netRevenue.dividedBy(count) : new D(0);

  return {
    transactionCount: count,
    grossSubtotal: sum("subtotal").toString(),
    discountTotal: sum("discountTotal").toString(),
    taxTotal: sum("taxTotal").toString(),
    grossTotal: grossTotal.toString(),
    refundCount: refunds._count?._all ?? 0,
    refundTotal: refundTotal.toString(),
    netRevenue: netRevenue.toString(),
    averageTransaction: average.toDecimalPlaces(2, D.ROUND_HALF_UP).toString(),
    paidTotal: sum("paidTotal").toString(),
  };
}

export async function getSalesByPaymentMethod(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: RangeInput;
}) {
  const outletFilter = resolveOutletFilter(params);
  const dateWhere = buildDateWhere(params.input);

  const paymentsWhere: Prisma.PaymentWhereInput = {
    merchantId: params.merchantId,
    status: "COMPLETED",
    ...(outletFilter ? { outletId: outletFilter } : {}),
    ...(dateWhere ? { paidAt: dateWhere } : {}),
    sale: { status: { notIn: EXCLUDED_STATUSES } },
  };

  const payments = await db.payment.findMany({
    where: paymentsWhere,
    include: { paymentMethod: { select: { code: true, name: true } } },
  });

  const grouped = new Map<
    string,
    {
      code: string;
      name: string;
      payment: Prisma.Decimal;
      refund: Prisma.Decimal;
    }
  >();

  for (const payment of payments) {
    const key = payment.paymentMethod.code;
    const entry = grouped.get(key) ?? {
      code: key,
      name: payment.paymentMethod.name,
      payment: new D(0),
      refund: new D(0),
    };
    if (payment.direction === "PAYMENT") {
      entry.payment = entry.payment.plus(payment.amount);
    } else {
      entry.refund = entry.refund.plus(payment.amount);
    }
    grouped.set(key, entry);
  }

  return [...grouped.values()].map((entry) => ({
    code: entry.code,
    name: entry.name,
    paymentTotal: entry.payment.toString(),
    refundTotal: entry.refund.toString(),
    netTotal: entry.payment.minus(entry.refund).toString(),
  }));
}

export async function getSalesByProduct(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: RangeInput;
}) {
  const outletFilter = resolveOutletFilter(params);
  const dateWhere = buildDateWhere(params.input);

  const items = await db.saleItem.groupBy({
    by: ["productId", "productNameSnapshot"],
    where: {
      sale: {
        merchantId: params.merchantId,
        status: { notIn: EXCLUDED_STATUSES },
        ...(outletFilter ? { outletId: outletFilter } : {}),
        ...(dateWhere ? { soldAt: dateWhere } : {}),
      },
    },
    _sum: { qty: true, lineTotal: true, refundedQty: true },
    _count: { _all: true },
  });

  return items
    .map((item) => ({
      productId: item.productId,
      productName: item.productNameSnapshot,
      qtySold: (item._sum?.qty ?? new D(0)).toString(),
      qtyRefunded: (item._sum?.refundedQty ?? new D(0)).toString(),
      lineTotal: (item._sum?.lineTotal ?? new D(0)).toString(),
      transactionCount: item._count?._all ?? 0,
    }))
    .sort((a, b) => Number(b.lineTotal) - Number(a.lineTotal));
}

export async function exportReportCsv(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: RangeInput & {
    type:
      | "sales"
      | "products"
      | "payments"
      | "inventory"
      | "profit"
      | "stock_valuation"
      | "debt_aging";
  };
}) {
  const outletFilter = resolveOutletFilter(params);
  const dateWhere = buildDateWhere(params.input);
  const { merchantId } = params;

  if (params.input.type === "sales") {
    const sales = await db.sale.findMany({
      where: {
        merchantId,
        ...(outletFilter ? { outletId: outletFilter } : {}),
        ...(dateWhere ? { soldAt: dateWhere } : {}),
        status: { notIn: EXCLUDED_STATUSES },
      },
      include: {
        outlet: { select: { name: true } },
        cashier: { select: { name: true } },
        customer: { select: { name: true } },
      },
      orderBy: { soldAt: "desc" },
    });
    const rows = sales.map((sale) => ({
      receiptNo: sale.receiptNo,
      soldAt: sale.soldAt.toISOString(),
      outlet: sale.outlet.name,
      cashier: sale.cashier.name,
      customer: sale.customer?.name ?? "",
      status: sale.status,
      subtotal: sale.subtotal.toString(),
      discountTotal: sale.discountTotal.toString(),
      taxTotal: sale.taxTotal.toString(),
      total: sale.total.toString(),
      paidTotal: sale.paidTotal.toString(),
    }));
    return {
      filename: `laporan-penjualan.csv`,
      content: toCsv(rows, [
        "receiptNo",
        "soldAt",
        "outlet",
        "cashier",
        "customer",
        "status",
        "subtotal",
        "discountTotal",
        "taxTotal",
        "total",
        "paidTotal",
      ]),
    };
  }

  if (params.input.type === "products") {
    const items = await getSalesByProduct({
      merchantId,
      allowedOutletIds: params.allowedOutletIds,
      input: params.input,
    });
    return {
      filename: `laporan-produk.csv`,
      content: toCsv(items, [
        "productName",
        "qtySold",
        "qtyRefunded",
        "lineTotal",
        "transactionCount",
      ]),
    };
  }

  if (params.input.type === "payments") {
    const items = await getSalesByPaymentMethod({
      merchantId,
      allowedOutletIds: params.allowedOutletIds,
      input: params.input,
    });
    return {
      filename: `laporan-metode-bayar.csv`,
      content: toCsv(items, [
        "code",
        "name",
        "paymentTotal",
        "refundTotal",
        "netTotal",
      ]),
    };
  }

  if (params.input.type === "profit") {
    const profit = await getProfitSummary({
      merchantId,
      allowedOutletIds: params.allowedOutletIds,
      input: params.input,
    });
    return {
      filename: "laporan-laba-kotor.csv",
      content: toCsv(
        [
          {
            netRevenue: profit.netRevenue,
            cogs: profit.cogs,
            grossProfit: profit.grossProfit,
            marginPercent: profit.marginPercent,
            transactionCount: profit.transactionCount,
          },
        ],
        [
          "netRevenue",
          "cogs",
          "grossProfit",
          "marginPercent",
          "transactionCount",
        ],
      ),
    };
  }

  if (params.input.type === "stock_valuation") {
    const valuation = await getStockValuation({
      merchantId,
      allowedOutletIds: params.allowedOutletIds,
      input: { outletId: params.input.outletId },
    });
    return {
      filename: "laporan-valuasi-stok.csv",
      content: toCsv(
        valuation.items.map((item) => ({
          outletName: item.outletName,
          sku: item.productSku,
          productName: item.productName,
          unit: item.unit,
          qtyOnHand: item.qtyOnHand,
          costPrice: item.costPrice,
          value: item.value,
          minStock: item.minStock,
          isLowStock: item.isLowStock,
        })),
        [
          "outletName",
          "sku",
          "productName",
          "unit",
          "qtyOnHand",
          "costPrice",
          "value",
          "minStock",
          "isLowStock",
        ],
      ),
    };
  }

  if (params.input.type === "debt_aging") {
    const aging = await getDebtAging({
      merchantId,
      allowedOutletIds: params.allowedOutletIds,
      input: { outletId: params.input.outletId },
    });
    return {
      filename: "laporan-aging-piutang.csv",
      content: toCsv(
        aging.items.map((item) => ({
          customerName: item.customerName,
          receiptNo: item.receiptNo,
          outletName: item.outletName,
          remainingAmount: item.remainingAmount,
          bucket: item.bucket,
          daysOverdue: item.daysOverdue,
          dueDate: item.dueDate?.toISOString() ?? "",
        })),
        [
          "customerName",
          "receiptNo",
          "outletName",
          "remainingAmount",
          "bucket",
          "daysOverdue",
          "dueDate",
        ],
      ),
    };
  }

  const balances = await db.stockBalance.findMany({
    where: {
      merchantId,
      ...(outletFilter ? { outletId: outletFilter } : {}),
      product: { deletedAt: null },
    },
    include: {
      product: {
        select: { name: true, sku: true, unit: true, minStock: true },
      },
      outlet: { select: { name: true, code: true } },
    },
    orderBy: [{ outlet: { name: "asc" } }, { product: { name: "asc" } }],
  });

  return {
    filename: `laporan-inventori.csv`,
    content: toCsv(
      balances.map((balance) => ({
        outletCode: balance.outlet.code,
        outletName: balance.outlet.name,
        sku: balance.product.sku,
        productName: balance.product.name,
        unit: balance.product.unit,
        qtyOnHand: balance.qtyOnHand.toString(),
        minStock: balance.product.minStock.toString(),
      })),
      [
        "outletCode",
        "outletName",
        "sku",
        "productName",
        "unit",
        "qtyOnHand",
        "minStock",
      ],
    ),
  };
}

export async function getProfitSummary(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: RangeInput;
}) {
  const outletFilter = resolveOutletFilter(params);
  const dateWhere = buildDateWhere(params.input);

  const salesWhere: Prisma.SaleWhereInput = {
    merchantId: params.merchantId,
    ...(outletFilter ? { outletId: outletFilter } : {}),
    ...(dateWhere ? { soldAt: dateWhere } : {}),
    status: { notIn: EXCLUDED_STATUSES },
  };
  const refundWhere: Prisma.RefundWhereInput = {
    merchantId: params.merchantId,
    ...(outletFilter ? { outletId: outletFilter } : {}),
    ...(dateWhere ? { refundedAt: dateWhere } : {}),
  };

  const [salesTotals, refunds, items] = await Promise.all([
    db.sale.aggregate({
      where: salesWhere,
      _sum: { total: true },
      _count: { _all: true },
    }),
    db.refund.aggregate({
      where: refundWhere,
      _sum: { total: true },
    }),
    db.saleItem.findMany({
      where: { sale: salesWhere },
      select: { qty: true, refundedQty: true, unitCost: true },
    }),
  ]);

  const grossTotal = salesTotals._sum?.total ?? new D(0);
  const refundTotal = refunds._sum?.total ?? new D(0);
  const netRevenue = grossTotal.minus(refundTotal);
  const cogs = items.reduce(
    (sum, item) =>
      sum.plus(item.unitCost.times(item.qty.minus(item.refundedQty))),
    new D(0),
  );
  const grossProfit = netRevenue.minus(cogs);
  const marginPercent = netRevenue.gt(0)
    ? grossProfit
        .times(100)
        .dividedBy(netRevenue)
        .toDecimalPlaces(2, D.ROUND_HALF_UP)
    : new D(0);

  return {
    netRevenue: netRevenue.toDecimalPlaces(2, D.ROUND_HALF_UP).toString(),
    cogs: cogs.toDecimalPlaces(2, D.ROUND_HALF_UP).toString(),
    grossProfit: grossProfit.toDecimalPlaces(2, D.ROUND_HALF_UP).toString(),
    marginPercent: marginPercent.toString(),
    transactionCount: salesTotals._count?._all ?? 0,
    refundTotal: refundTotal.toDecimalPlaces(2, D.ROUND_HALF_UP).toString(),
  };
}

export async function getStockValuation(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: { outletId?: string };
}) {
  const outletFilter = resolveOutletFilter(params);
  const balances = await db.stockBalance.findMany({
    where: {
      merchantId: params.merchantId,
      ...(outletFilter ? { outletId: outletFilter } : {}),
      product: { deletedAt: null },
    },
    include: {
      product: {
        select: {
          name: true,
          sku: true,
          unit: true,
          costPrice: true,
          minStock: true,
        },
      },
      outlet: { select: { name: true, code: true } },
    },
    orderBy: [{ outlet: { name: "asc" } }, { product: { name: "asc" } }],
  });

  let totalValue = new D(0);
  const items = balances.map((balance) => {
    const value = balance.qtyOnHand.times(balance.product.costPrice);
    totalValue = totalValue.plus(value);
    const isLowStock =
      Number(balance.product.minStock) > 0 &&
      Number(balance.qtyOnHand) <= Number(balance.product.minStock);
    return {
      outletId: balance.outletId,
      outletName: balance.outlet.name,
      outletCode: balance.outlet.code,
      productId: balance.productId,
      productName: balance.product.name,
      productSku: balance.product.sku,
      unit: balance.product.unit,
      qtyOnHand: balance.qtyOnHand.toString(),
      costPrice: balance.product.costPrice.toString(),
      value: value.toDecimalPlaces(2, D.ROUND_HALF_UP).toString(),
      minStock: balance.product.minStock.toString(),
      isLowStock,
    };
  });

  return {
    totalValue: totalValue.toDecimalPlaces(2, D.ROUND_HALF_UP).toString(),
    totalItems: items.length,
    lowStockCount: items.filter((item) => item.isLowStock).length,
    items,
  };
}

const AGING_BUCKETS = ["0-30", "31-60", "61-90", ">90"] as const;

export async function getDebtAging(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: { outletId?: string; asOf?: string };
}) {
  const outletFilter = resolveOutletFilter(params);
  const asOf = params.input.asOf ? new Date(params.input.asOf) : new Date();
  if (Number.isNaN(asOf.getTime())) {
    throw new AppError("BAD_REQUEST", "Tanggal asOf tidak valid");
  }

  const debts = await db.debt.findMany({
    where: {
      merchantId: params.merchantId,
      status: { in: ["OPEN", "PARTIAL"] },
      ...(outletFilter ? { outletId: outletFilter } : {}),
    },
    include: {
      customer: { select: { name: true } },
      sale: { select: { receiptNo: true } },
      outlet: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  const buckets = AGING_BUCKETS.map((label) => ({
    label,
    count: 0,
    total: new D(0),
  }));
  let totalOutstanding = new D(0);

  const items = debts.map((debt) => {
    const reference = debt.dueDate ?? debt.createdAt;
    const daysOverdue = Math.max(
      0,
      Math.floor(
        (asOf.getTime() - reference.getTime()) / (24 * 60 * 60 * 1000),
      ),
    );
    const index =
      daysOverdue <= 30 ? 0 : daysOverdue <= 60 ? 1 : daysOverdue <= 90 ? 2 : 3;
    const bucket = buckets[index]!;
    bucket.count += 1;
    bucket.total = bucket.total.plus(debt.remainingAmount);
    totalOutstanding = totalOutstanding.plus(debt.remainingAmount);

    return {
      debtId: debt.id,
      customerId: debt.customerId,
      customerName: debt.customer.name,
      receiptNo: debt.sale.receiptNo,
      outletName: debt.outlet.name,
      remainingAmount: debt.remainingAmount.toString(),
      dueDate: debt.dueDate,
      bucket: bucket.label,
      daysOverdue,
    };
  });

  return {
    asOf,
    buckets: buckets.map((bucket) => ({
      label: bucket.label,
      count: bucket.count,
      total: bucket.total.toDecimalPlaces(2, D.ROUND_HALF_UP).toString(),
    })),
    items,
    totalOutstanding: totalOutstanding
      .toDecimalPlaces(2, D.ROUND_HALF_UP)
      .toString(),
  };
}

export async function getSalesByCashier(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: RangeInput;
}) {
  const outletFilter = resolveOutletFilter(params);
  const dateWhere = buildDateWhere(params.input);

  const rows = await db.sale.groupBy({
    by: ["cashierUserId"],
    where: {
      merchantId: params.merchantId,
      status: { notIn: EXCLUDED_STATUSES },
      ...(outletFilter ? { outletId: outletFilter } : {}),
      ...(dateWhere ? { soldAt: dateWhere } : {}),
    },
    _count: { _all: true },
    _sum: { total: true },
  });

  const users = await db.user.findMany({
    where: { id: { in: rows.map((row) => row.cashierUserId) } },
    select: { id: true, name: true },
  });
  const nameById = new Map(users.map((user) => [user.id, user.name]));

  return rows.map((row) => ({
    cashierUserId: row.cashierUserId,
    cashierName: nameById.get(row.cashierUserId) ?? "-",
    transactionCount: row._count?._all ?? 0,
    total: (row._sum?.total ?? new D(0)).toString(),
  }));
}
