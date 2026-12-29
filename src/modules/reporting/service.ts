import { Prisma } from "~/generated/prisma/client";
import { toCsv } from "~/lib/csv";
import { db } from "~/server/db";
import { AppError } from "~/server/errors";

const D = Prisma.Decimal;
const EXCLUDED_STATUSES: Array<"VOID" | "REFUNDED"> = ["VOID", "REFUNDED"];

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
  input: RangeInput & { type: "sales" | "products" | "payments" | "inventory" };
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
