import { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";
import {
  withTransaction,
  type TransactionClient,
} from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { assertWritable } from "~/modules/billing/entitlement";
import { notifyLowStockIfNeeded } from "~/modules/notification/service";
import type {
  CreatePurchaseInputSchema,
  CreateSupplierInputSchema,
  UpdateSupplierInputSchema,
} from "~/modules/purchase/schemas";

const D = Prisma.Decimal;

async function nextPurchaseNo(
  tx: TransactionClient,
  merchantId: string,
  outletCode: string,
  date: Date,
) {
  const dateKey = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  const lockKey = `purchase:${merchantId}:${outletCode}:${dateKey}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
  const prefix = `PO/${outletCode}/${dateKey}/`;
  const last = await tx.purchase.findFirst({
    where: { merchantId, purchaseNo: { startsWith: prefix } },
    orderBy: { purchaseNo: "desc" },
    select: { purchaseNo: true },
  });
  const lastSeq = last ? Number(last.purchaseNo.split("/").pop()) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

export async function listSuppliers(params: {
  merchantId: string;
  input: { search?: string; page: number; pageSize: number };
}) {
  const where: Prisma.SupplierWhereInput = {
    merchantId: params.merchantId,
    ...(params.input.search
      ? {
          OR: [
            {
              name: {
                contains: params.input.search,
                mode: "insensitive",
              },
            },
            {
              phone: {
                contains: params.input.search,
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.supplier.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (params.input.page - 1) * params.input.pageSize,
      take: params.input.pageSize,
    }),
    db.supplier.count({ where }),
  ]);

  return {
    items: items.map((supplier) => ({
      id: supplier.id,
      name: supplier.name,
      phone: supplier.phone,
      email: supplier.email,
      address: supplier.address,
      isActive: supplier.isActive,
    })),
    total,
    page: params.input.page,
    pageSize: params.input.pageSize,
  };
}

export async function createSupplier(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: CreateSupplierInputSchema;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const supplier = await tx.supplier.create({
      data: {
        merchantId: params.merchantId,
        name: params.input.name,
        phone: params.input.phone ?? null,
        email: params.input.email ?? null,
        address: params.input.address ?? null,
      },
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "supplier.created",
      entityType: "Supplier",
      entityId: supplier.id,
      afterData: { name: supplier.name },
      headers: params.headers,
    });
    return { id: supplier.id };
  });
}

export async function updateSupplier(params: {
  merchantId: string;
  supplierId: string;
  userId: string;
  headers: Headers;
  input: UpdateSupplierInputSchema;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const existing = await tx.supplier.findFirst({
      where: { id: params.supplierId, merchantId: params.merchantId },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Supplier tidak ditemukan", {
        httpStatus: 404,
      });
    }
    const updated = await tx.supplier.update({
      where: { id: existing.id },
      data: {
        ...(params.input.name !== undefined ? { name: params.input.name } : {}),
        ...(params.input.phone !== undefined
          ? { phone: params.input.phone }
          : {}),
        ...(params.input.email !== undefined
          ? { email: params.input.email }
          : {}),
        ...(params.input.address !== undefined
          ? { address: params.input.address }
          : {}),
        ...(params.input.isActive !== undefined
          ? { isActive: params.input.isActive }
          : {}),
      },
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "supplier.updated",
      entityType: "Supplier",
      entityId: existing.id,
      beforeData: { name: existing.name, isActive: existing.isActive },
      afterData: { name: updated.name, isActive: updated.isActive },
      headers: params.headers,
    });
    return { id: updated.id };
  });
}

const purchaseInclude = {
  supplier: { select: { id: true, name: true } },
  outlet: { select: { id: true, name: true, code: true } },
  items: {
    include: {
      product: { select: { id: true, name: true, sku: true, unit: true } },
    },
  },
} satisfies Prisma.PurchaseInclude;

type PurchaseWithRelations = Prisma.PurchaseGetPayload<{
  include: typeof purchaseInclude;
}>;

function mapPurchase(purchase: PurchaseWithRelations) {
  return {
    id: purchase.id,
    purchaseNo: purchase.purchaseNo,
    status: purchase.status,
    outletId: purchase.outletId,
    outletName: purchase.outlet.name,
    supplierId: purchase.supplierId,
    supplierName: purchase.supplier?.name ?? null,
    total: purchase.total.toString(),
    notes: purchase.notes,
    orderedAt: purchase.orderedAt,
    receivedAt: purchase.receivedAt,
    createdAt: purchase.createdAt,
    items: purchase.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.product.name,
      productSku: item.product.sku,
      unit: item.product.unit,
      qtyOrdered: item.qtyOrdered.toString(),
      qtyReceived: item.qtyReceived.toString(),
      qtyReturned: item.qtyReturned.toString(),
      unitCost: item.unitCost.toString(),
      lineTotal: item.lineTotal.toString(),
    })),
  };
}

export async function listPurchases(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: {
    outletId?: string;
    status?: "DRAFT" | "ORDERED" | "RECEIVED" | "PARTIAL" | "CANCELED";
    supplierId?: string;
    search?: string;
    page: number;
    pageSize: number;
  };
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

  const where: Prisma.PurchaseWhereInput = {
    merchantId,
    ...(input.outletId
      ? { outletId: input.outletId }
      : allowedOutletIds !== null
        ? { outletId: { in: allowedOutletIds } }
        : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.supplierId ? { supplierId: input.supplierId } : {}),
    ...(input.search
      ? { purchaseNo: { contains: input.search, mode: "insensitive" } }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.purchase.findMany({
      where,
      include: purchaseInclude,
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.purchase.count({ where }),
  ]);

  return {
    items: items.map(mapPurchase),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getPurchase(params: {
  merchantId: string;
  purchaseId: string;
  allowedOutletIds: string[] | null;
}) {
  const purchase = await db.purchase.findFirst({
    where: { id: params.purchaseId, merchantId: params.merchantId },
    include: purchaseInclude,
  });
  if (!purchase) {
    throw new AppError("NOT_FOUND", "Purchase order tidak ditemukan", {
      httpStatus: 404,
    });
  }
  if (
    params.allowedOutletIds !== null &&
    !params.allowedOutletIds.includes(purchase.outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }
  return mapPurchase(purchase);
}

export async function createPurchase(params: {
  merchantId: string;
  outlet: { id: string; code: string };
  userId: string;
  headers: Headers;
  input: CreatePurchaseInputSchema;
}) {
  const { merchantId, outlet, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    if (input.supplierId) {
      const supplier = await tx.supplier.findFirst({
        where: {
          id: input.supplierId,
          merchantId,
          isActive: true,
        },
        select: { id: true },
      });
      if (!supplier) {
        throw new AppError("NOT_FOUND", "Supplier tidak ditemukan", {
          httpStatus: 404,
        });
      }
    }

    const productIds = [...new Set(input.items.map((item) => item.productId))];
    const products = await tx.product.findMany({
      where: { id: { in: productIds }, merchantId, deletedAt: null },
      select: { id: true, name: true },
    });
    if (products.length !== productIds.length) {
      throw new AppError("NOT_FOUND", "Ada produk yang tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const total = input.items.reduce(
      (sum, item) =>
        sum.plus(new D(item.qtyOrdered).times(new D(item.unitCost))),
      new D(0),
    );

    const purchaseNo = await nextPurchaseNo(
      tx,
      merchantId,
      outlet.code,
      new Date(),
    );

    const purchase = await tx.purchase.create({
      data: {
        merchantId,
        outletId: outlet.id,
        supplierId: input.supplierId ?? null,
        purchaseNo,
        status: "ORDERED",
        orderedAt: new Date(),
        total: total.toDecimalPlaces(2, D.ROUND_HALF_UP),
        notes: input.notes ?? null,
        items: {
          create: input.items.map((item) => ({
            productId: item.productId,
            qtyOrdered: item.qtyOrdered,
            unitCost: item.unitCost,
            lineTotal: new D(item.qtyOrdered)
              .times(new D(item.unitCost))
              .toDecimalPlaces(2, D.ROUND_HALF_UP),
          })),
        },
      },
      include: purchaseInclude,
    });

    await recordAudit(tx, {
      merchantId,
      outletId: outlet.id,
      actorUserId: userId,
      action: "purchase.created",
      entityType: "Purchase",
      entityId: purchase.id,
      afterData: { purchaseNo, total: purchase.total.toString() },
      headers,
    });

    return mapPurchase(purchase);
  });
}

export async function receivePurchase(params: {
  merchantId: string;
  purchaseId: string;
  allowedOutletIds: string[] | null;
  userId: string;
  headers: Headers;
  input: { items: Array<{ purchaseItemId: string; qtyReceived: string }> };
}) {
  const { merchantId, purchaseId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const purchase = await tx.purchase.findFirst({
      where: { id: purchaseId, merchantId },
      include: { items: true },
    });
    if (!purchase) {
      throw new AppError("NOT_FOUND", "Purchase order tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (
      params.allowedOutletIds !== null &&
      !params.allowedOutletIds.includes(purchase.outletId)
    ) {
      throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
        httpStatus: 403,
      });
    }
    if (purchase.status !== "ORDERED" && purchase.status !== "PARTIAL") {
      throw new AppError(
        "CONFLICT",
        "Purchase order tidak dapat diterima pada status ini",
        { httpStatus: 409 },
      );
    }

    const itemById = new Map(purchase.items.map((item) => [item.id, item]));
    const receivedLines: Array<{
      productId: string;
      qty: Prisma.Decimal;
      unitCost: Prisma.Decimal;
    }> = [];

    for (const entry of input.items) {
      const purchaseItem = itemById.get(entry.purchaseItemId);
      if (!purchaseItem) {
        throw new AppError("NOT_FOUND", "Item purchase tidak ditemukan", {
          httpStatus: 404,
        });
      }
      const qty = new D(entry.qtyReceived);
      const remaining = new D(purchaseItem.qtyOrdered).minus(
        purchaseItem.qtyReceived,
      );
      if (qty.lte(0) || qty.gt(remaining)) {
        throw new AppError(
          "BAD_REQUEST",
          `Qty diterima tidak valid untuk ${entry.purchaseItemId}`,
          {
            httpStatus: 400,
            details: { remaining: remaining.toString() },
          },
        );
      }
      receivedLines.push({
        productId: purchaseItem.productId,
        qty,
        unitCost: new D(purchaseItem.unitCost),
      });
    }

    const affectedProductIds = [
      ...new Set(receivedLines.map((line) => line.productId)),
    ];
    const products = await tx.product.findMany({
      where: { id: { in: affectedProductIds } },
      select: { id: true, trackStock: true },
    });
    const trackStock = new Map(products.map((p) => [p.id, p.trackStock]));

    // Update each item explicitly using input entries to keep mapping accurate.
    for (const entry of input.items) {
      await tx.purchaseItem.update({
        where: { id: entry.purchaseItemId },
        data: { qtyReceived: { increment: entry.qtyReceived } },
      });
    }

    const grouped = new Map<
      string,
      { qty: Prisma.Decimal; unitCost: Prisma.Decimal }
    >();
    for (const line of receivedLines) {
      if (!trackStock.get(line.productId)) continue;
      const existing = grouped.get(line.productId);
      grouped.set(line.productId, {
        qty: existing ? existing.qty.plus(line.qty) : line.qty,
        unitCost: line.unitCost,
      });
    }

    const sortedProducts = [...grouped.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );

    for (const [productId, line] of sortedProducts) {
      await tx.stockBalance.upsert({
        where: {
          outletId_productId: {
            outletId: purchase.outletId,
            productId,
          },
        },
        update: {},
        create: {
          merchantId,
          outletId: purchase.outletId,
          productId,
        },
      });

      const updated = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
        UPDATE "r_stock_balance"
        SET "qty_on_hand" = "qty_on_hand" + ${line.qty.toString()}::numeric,
            "updated_at" = NOW()
        WHERE "outlet_id" = ${purchase.outletId} AND "product_id" = ${productId}
        RETURNING "qty_on_hand"
      `;

      await tx.stockMovement.create({
        data: {
          merchantId,
          outletId: purchase.outletId,
          productId,
          type: "PURCHASE_IN",
          qty: line.qty,
          balanceAfter: String(updated[0]?.qty_on_hand ?? "0"),
          unitCost: line.unitCost,
          referenceType: "PURCHASE",
          referenceId: purchase.id,
          notes: `Penerimaan ${purchase.purchaseNo}`,
          createdByUserId: userId,
        },
      });

      await tx.product.updateMany({
        where: { id: productId },
        data: { costPrice: line.unitCost },
      });
    }

    const refreshedItems = await tx.purchaseItem.findMany({
      where: { purchaseId: purchase.id },
    });
    const allReceived = refreshedItems.every((item) =>
      item.qtyReceived.gte(item.qtyOrdered),
    );
    const nextStatus = allReceived ? "RECEIVED" : "PARTIAL";

    await tx.purchase.update({
      where: { id: purchase.id },
      data: {
        status: nextStatus,
        receivedAt: allReceived ? new Date() : purchase.receivedAt,
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: purchase.outletId,
      type: "PURCHASE_RECEIVED",
      description: `Penerimaan barang ${purchase.purchaseNo}`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId: purchase.outletId,
      actorUserId: userId,
      action: "purchase.received",
      entityType: "Purchase",
      entityId: purchase.id,
      beforeData: { status: purchase.status },
      afterData: { status: nextStatus },
      headers,
    });

    await notifyLowStockIfNeeded(tx, {
      merchantId,
      outletId: purchase.outletId,
      productIds: affectedProductIds,
    });

    return { id: purchase.id, status: nextStatus };
  });
}

export async function cancelPurchase(params: {
  merchantId: string;
  purchaseId: string;
  allowedOutletIds: string[] | null;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const purchase = await tx.purchase.findFirst({
      where: { id: params.purchaseId, merchantId: params.merchantId },
      include: { items: true },
    });
    if (!purchase) {
      throw new AppError("NOT_FOUND", "Purchase order tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (
      params.allowedOutletIds !== null &&
      !params.allowedOutletIds.includes(purchase.outletId)
    ) {
      throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
        httpStatus: 403,
      });
    }
    if (
      purchase.items.some((item) => item.qtyReceived.gt(0)) ||
      purchase.status === "RECEIVED"
    ) {
      throw new AppError(
        "CONFLICT",
        "Purchase yang sudah diterima sebagian tidak dapat dibatalkan",
        { httpStatus: 409 },
      );
    }
    if (purchase.status === "CANCELED") {
      throw new AppError("CONFLICT", "Purchase sudah dibatalkan", {
        httpStatus: 409,
      });
    }

    await tx.purchase.update({
      where: { id: purchase.id },
      data: { status: "CANCELED" },
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      outletId: purchase.outletId,
      actorUserId: params.userId,
      action: "purchase.canceled",
      entityType: "Purchase",
      entityId: purchase.id,
      beforeData: { status: purchase.status },
      afterData: { status: "CANCELED" },
      headers: params.headers,
    });
    return { id: purchase.id };
  });
}

export async function returnPurchase(params: {
  merchantId: string;
  purchaseId: string;
  allowedOutletIds: string[] | null;
  userId: string;
  headers: Headers;
  input: {
    notes?: string;
    items: Array<{ purchaseItemId: string; qty: string; reason: string }>;
  };
}) {
  const { merchantId, purchaseId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const purchase = await tx.purchase.findFirst({
      where: { id: purchaseId, merchantId },
      include: { items: true },
    });
    if (!purchase) {
      throw new AppError("NOT_FOUND", "Purchase order tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (
      params.allowedOutletIds !== null &&
      !params.allowedOutletIds.includes(purchase.outletId)
    ) {
      throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
        httpStatus: 403,
      });
    }
    if (purchase.status !== "RECEIVED" && purchase.status !== "PARTIAL") {
      throw new AppError("CONFLICT", "Purchase belum diterima", {
        httpStatus: 409,
      });
    }

    const itemById = new Map(purchase.items.map((item) => [item.id, item]));
    const grouped = new Map<
      string,
      { qty: Prisma.Decimal; unitCost: Prisma.Decimal; reasons: string[] }
    >();

    for (const entry of input.items) {
      const item = itemById.get(entry.purchaseItemId);
      if (!item) {
        throw new AppError("NOT_FOUND", "Item purchase tidak ditemukan", {
          httpStatus: 404,
        });
      }
      const qty = new D(entry.qty);
      const available = item.qtyReceived.minus(item.qtyReturned);
      if (qty.lte(0) || qty.gt(available)) {
        throw new AppError("BAD_REQUEST", "Qty retur tidak valid", {
          httpStatus: 400,
          details: {
            purchaseItemId: item.id,
            availableQty: available.toString(),
          },
        });
      }
      const existing = grouped.get(item.productId);
      grouped.set(item.productId, {
        qty: existing ? existing.qty.plus(qty) : qty,
        unitCost: item.unitCost,
        reasons: [...(existing?.reasons ?? []), entry.reason],
      });
      await tx.purchaseItem.update({
        where: { id: item.id },
        data: { qtyReturned: { increment: qty } },
      });
    }

    const sorted = [...grouped.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [productId, line] of sorted) {
      const locked = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
        SELECT "qty_on_hand" FROM "r_stock_balance"
        WHERE "outlet_id" = ${purchase.outletId} AND "product_id" = ${productId}
        FOR UPDATE
      `;
      const current = new D(String(locked[0]?.qty_on_hand ?? "0"));
      if (!locked[0] || current.lt(line.qty)) {
        throw new AppError(
          "INSUFFICIENT_STOCK",
          "Stok produk tidak mencukupi untuk retur",
          {
            httpStatus: 409,
            details: {
              productId,
              currentQty: current.toString(),
              requestedQty: line.qty.toString(),
            },
          },
        );
      }

      const updated = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
        UPDATE "r_stock_balance"
        SET "qty_on_hand" = "qty_on_hand" - ${line.qty.toString()}::numeric,
            "updated_at" = NOW()
        WHERE "outlet_id" = ${purchase.outletId}
          AND "product_id" = ${productId}
          AND ("qty_on_hand" - ${line.qty.toString()}::numeric) >= 0
        RETURNING "qty_on_hand"
      `;
      if (!updated[0]) {
        throw new AppError(
          "INSUFFICIENT_STOCK",
          "Stok produk tidak mencukupi untuk retur",
          { httpStatus: 409 },
        );
      }

      const reasonNotes = [...new Set(line.reasons)].join(", ");
      await tx.stockMovement.create({
        data: {
          merchantId,
          outletId: purchase.outletId,
          productId,
          type: "PURCHASE_RETURN",
          qty: line.qty.negated(),
          balanceAfter: String(updated[0].qty_on_hand),
          unitCost: line.unitCost,
          referenceType: "PURCHASE_RETURN",
          referenceId: purchase.id,
          notes: `Retur ${purchase.purchaseNo}: ${reasonNotes}${input.notes ? ` - ${input.notes}` : ""}`,
          createdByUserId: userId,
        },
      });
    }

    await recordActivity(tx, {
      merchantId,
      outletId: purchase.outletId,
      type: "PRODUCT_STOCK_ADJUSTED",
      description: `Retur pembelian ${purchase.purchaseNo}`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId: purchase.outletId,
      actorUserId: userId,
      action: "purchase.returned",
      entityType: "Purchase",
      entityId: purchase.id,
      afterData: { itemCount: input.items.length },
      headers,
    });
    await notifyLowStockIfNeeded(tx, {
      merchantId,
      outletId: purchase.outletId,
      productIds: sorted.map(([productId]) => productId),
    });

    return { id: purchase.id, returnedItemCount: input.items.length };
  });
}
