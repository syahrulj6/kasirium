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

const D = Prisma.Decimal;

async function nextOpnameNo(
  tx: TransactionClient,
  merchantId: string,
  outletCode: string,
  date: Date,
) {
  const dateKey = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  const lockKey = `opname:${merchantId}:${dateKey}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
  const prefix = `OPN/${outletCode}/${dateKey}/`;
  const last = await tx.stockOpname.findFirst({
    where: { merchantId, opnameNo: { startsWith: prefix } },
    orderBy: { opnameNo: "desc" },
    select: { opnameNo: true },
  });
  const lastSeq = last ? Number(last.opnameNo.split("/").pop()) || 0 : 0;
  return `${prefix}${String(lastSeq + 1).padStart(4, "0")}`;
}

function assertOutletAccess(
  allowedOutletIds: string[] | null,
  outletId: string,
) {
  if (allowedOutletIds !== null && !allowedOutletIds.includes(outletId)) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }
}

export async function createOpname(params: {
  merchantId: string;
  outletId: string;
  userId: string;
  allowedOutletIds: string[] | null;
  headers: Headers;
  input: { categoryId?: string; notes?: string };
}) {
  const { merchantId, outletId, userId, allowedOutletIds, headers, input } =
    params;
  await assertWritable(merchantId);
  assertOutletAccess(allowedOutletIds, outletId);

  return withTransaction(async (tx) => {
    const outlet = await tx.outlet.findFirst({
      where: { id: outletId, merchantId, deletedAt: null, isActive: true },
      select: { id: true, code: true },
    });
    if (!outlet) {
      throw new AppError("NOT_FOUND", "Outlet tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const products = await tx.product.findMany({
      where: {
        merchantId,
        deletedAt: null,
        trackStock: true,
        ...(input.categoryId ? { categoryId: input.categoryId } : {}),
      },
      include: {
        stockBalances: { where: { outletId } },
      },
      orderBy: { name: "asc" },
    });
    if (products.length === 0) {
      throw new AppError(
        "BAD_REQUEST",
        "Tidak ada produk yang melacak stok untuk diopname",
      );
    }

    const opnameNo = await nextOpnameNo(
      tx,
      merchantId,
      outlet.code,
      new Date(),
    );
    const opname = await tx.stockOpname.create({
      data: {
        merchantId,
        outletId,
        opnameNo,
        status: "DRAFT",
        notes: input.notes ?? null,
        items: {
          create: products.map((product) => ({
            productId: product.id,
            systemQty: product.stockBalances[0]?.qtyOnHand ?? "0",
          })),
        },
      },
    });

    await recordAudit(tx, {
      merchantId,
      outletId,
      actorUserId: userId,
      action: "opname.created",
      entityType: "StockOpname",
      entityId: opname.id,
      afterData: { opnameNo, itemCount: products.length },
      headers,
    });

    return { id: opname.id, opnameNo, itemCount: products.length };
  });
}

export async function listOpnames(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: {
    outletId?: string;
    status?: "DRAFT" | "COMPLETED" | "CANCELED";
    page: number;
    pageSize: number;
  };
}) {
  const { merchantId, allowedOutletIds, input } = params;
  if (input.outletId) assertOutletAccess(allowedOutletIds, input.outletId);

  const where: Prisma.StockOpnameWhereInput = {
    merchantId,
    ...(input.outletId ? { outletId: input.outletId } : {}),
    ...(allowedOutletIds !== null
      ? { outletId: { in: allowedOutletIds } }
      : {}),
    ...(input.status ? { status: input.status } : {}),
  };

  const [items, total] = await Promise.all([
    db.stockOpname.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true, code: true } },
        items: { select: { countedQty: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.stockOpname.count({ where }),
  ]);

  return {
    items: items.map((opname) => ({
      id: opname.id,
      opnameNo: opname.opnameNo,
      status: opname.status,
      outletId: opname.outletId,
      outletName: opname.outlet.name,
      notes: opname.notes,
      itemCount: opname.items.length,
      countedCount: opname.items.filter((item) => item.countedQty !== null)
        .length,
      completedAt: opname.completedAt,
      createdAt: opname.createdAt,
    })),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getOpname(params: {
  merchantId: string;
  opnameId: string;
  allowedOutletIds: string[] | null;
}) {
  const opname = await db.stockOpname.findFirst({
    where: { id: params.opnameId, merchantId: params.merchantId },
    include: {
      outlet: { select: { id: true, name: true, code: true } },
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              unit: true,
              minStock: true,
            },
          },
        },
        orderBy: { product: { name: "asc" } },
      },
    },
  });
  if (!opname) {
    throw new AppError("NOT_FOUND", "Stock opname tidak ditemukan", {
      httpStatus: 404,
    });
  }
  assertOutletAccess(params.allowedOutletIds, opname.outletId);

  return {
    id: opname.id,
    opnameNo: opname.opnameNo,
    status: opname.status,
    outletId: opname.outletId,
    outletName: opname.outlet.name,
    notes: opname.notes,
    completedAt: opname.completedAt,
    createdAt: opname.createdAt,
    items: opname.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.product.name,
      productSku: item.product.sku,
      unit: item.product.unit,
      systemQty: item.systemQty.toString(),
      countedQty: item.countedQty?.toString() ?? null,
      differenceQty: item.differenceQty?.toString() ?? null,
    })),
  };
}

export async function updateOpnameItems(params: {
  merchantId: string;
  opnameId: string;
  allowedOutletIds: string[] | null;
  userId: string;
  headers: Headers;
  input: { items: Array<{ itemId: string; countedQty: string }> };
}) {
  const { merchantId, opnameId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const opname = await tx.stockOpname.findFirst({
      where: { id: opnameId, merchantId },
      include: { items: true },
    });
    if (!opname) {
      throw new AppError("NOT_FOUND", "Stock opname tidak ditemukan", {
        httpStatus: 404,
      });
    }
    assertOutletAccess(params.allowedOutletIds, opname.outletId);
    if (opname.status !== "DRAFT") {
      throw new AppError("CONFLICT", "Opname sudah final", {
        httpStatus: 409,
      });
    }

    const itemById = new Map(opname.items.map((item) => [item.id, item]));
    for (const entry of input.items) {
      const item = itemById.get(entry.itemId);
      if (!item) {
        throw new AppError("NOT_FOUND", "Item opname tidak ditemukan", {
          httpStatus: 404,
        });
      }
      const counted = new D(entry.countedQty);
      const difference = counted.minus(item.systemQty);
      await tx.stockOpnameItem.update({
        where: { id: item.id },
        data: { countedQty: counted, differenceQty: difference },
      });
    }

    await recordAudit(tx, {
      merchantId,
      outletId: opname.outletId,
      actorUserId: userId,
      action: "opname.items_updated",
      entityType: "StockOpname",
      entityId: opname.id,
      headers,
    });

    return { id: opname.id };
  });
}

export async function completeOpname(params: {
  merchantId: string;
  opnameId: string;
  allowedOutletIds: string[] | null;
  userId: string;
  headers: Headers;
}) {
  const { merchantId, opnameId, userId, headers } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const opname = await tx.stockOpname.findFirst({
      where: { id: opnameId, merchantId },
      include: {
        items: { include: { product: { select: { name: true } } } },
      },
    });
    if (!opname) {
      throw new AppError("NOT_FOUND", "Stock opname tidak ditemukan", {
        httpStatus: 404,
      });
    }
    assertOutletAccess(params.allowedOutletIds, opname.outletId);
    if (opname.status !== "DRAFT") {
      throw new AppError("CONFLICT", "Opname sudah final", {
        httpStatus: 409,
      });
    }

    const uncounted = opname.items.find((item) => item.countedQty === null);
    if (uncounted) {
      throw new AppError(
        "BAD_REQUEST",
        `Item ${uncounted.product.name} belum dihitung`,
      );
    }

    const sortedItems = [...opname.items].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );
    const adjustedProductIds: string[] = [];

    for (const item of sortedItems) {
      const locked = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
        SELECT "qty_on_hand" FROM "r_stock_balance"
        WHERE "outlet_id" = ${opname.outletId} AND "product_id" = ${item.productId}
        FOR UPDATE
      `;
      const current = new D(String(locked[0]?.qty_on_hand ?? "0"));
      if (!locked[0]) {
        throw new AppError(
          "STOCK_CHANGED",
          `Saldo stok ${item.product.name} tidak ditemukan`,
          { httpStatus: 409 },
        );
      }
      if (!current.eq(item.systemQty)) {
        throw new AppError(
          "STOCK_CHANGED",
          `Stok ${item.product.name} berubah sejak opname dibuat. Buat opname baru.`,
          {
            httpStatus: 409,
            details: {
              itemId: item.id,
              productId: item.productId,
              systemQty: item.systemQty.toString(),
              currentQty: current.toString(),
            },
          },
        );
      }

      const counted = new D(item.countedQty ?? 0);
      const difference = counted.minus(item.systemQty);
      if (difference.eq(0)) continue;

      const updated = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
        UPDATE "r_stock_balance"
        SET "qty_on_hand" = "qty_on_hand" + ${difference.toString()}::numeric,
            "updated_at" = NOW()
        WHERE "outlet_id" = ${opname.outletId}
          AND "product_id" = ${item.productId}
          AND ("qty_on_hand" + ${difference.toString()}::numeric) >= 0
        RETURNING "qty_on_hand"
      `;
      if (!updated[0]) {
        throw new AppError(
          "INSUFFICIENT_STOCK",
          `Hasil opname membuat stok ${item.product.name} negatif`,
          { httpStatus: 409 },
        );
      }

      await tx.stockMovement.create({
        data: {
          merchantId,
          outletId: opname.outletId,
          productId: item.productId,
          type: difference.gt(0) ? "ADJUSTMENT_IN" : "ADJUSTMENT_OUT",
          qty: difference,
          balanceAfter: String(updated[0].qty_on_hand),
          referenceType: "STOCK_OPNAME",
          referenceId: opname.id,
          notes: `Penyesuaian opname ${opname.opnameNo}`,
          createdByUserId: userId,
        },
      });
      adjustedProductIds.push(item.productId);
    }

    await tx.stockOpname.update({
      where: { id: opname.id },
      data: {
        status: "COMPLETED",
        completedByUserId: userId,
        completedAt: new Date(),
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: opname.outletId,
      type: "PRODUCT_STOCK_ADJUSTED",
      description: `Stock opname ${opname.opnameNo} selesai`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId: opname.outletId,
      actorUserId: userId,
      action: "opname.completed",
      entityType: "StockOpname",
      entityId: opname.id,
      afterData: { adjustedItems: adjustedProductIds.length },
      headers,
    });

    if (adjustedProductIds.length > 0) {
      await notifyLowStockIfNeeded(tx, {
        merchantId,
        outletId: opname.outletId,
        productIds: adjustedProductIds,
      });
    }

    return { id: opname.id, adjustedItems: adjustedProductIds.length };
  });
}

export async function cancelOpname(params: {
  merchantId: string;
  opnameId: string;
  allowedOutletIds: string[] | null;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const opname = await tx.stockOpname.findFirst({
      where: { id: params.opnameId, merchantId: params.merchantId },
    });
    if (!opname) {
      throw new AppError("NOT_FOUND", "Stock opname tidak ditemukan", {
        httpStatus: 404,
      });
    }
    assertOutletAccess(params.allowedOutletIds, opname.outletId);
    if (opname.status !== "DRAFT") {
      throw new AppError("CONFLICT", "Opname sudah final", {
        httpStatus: 409,
      });
    }

    await tx.stockOpname.update({
      where: { id: opname.id },
      data: { status: "CANCELED" },
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      outletId: opname.outletId,
      actorUserId: params.userId,
      action: "opname.canceled",
      entityType: "StockOpname",
      entityId: opname.id,
      beforeData: { status: "DRAFT" },
      afterData: { status: "CANCELED" },
      headers: params.headers,
    });
    return { id: opname.id };
  });
}
