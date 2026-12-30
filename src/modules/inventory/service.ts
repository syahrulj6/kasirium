import { Prisma } from "~/generated/prisma/client";
import type { TransactionClient } from "~/server/db/transaction";
import { withTransaction } from "~/server/db/transaction";
import { db } from "~/server/db";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { assertWritable } from "~/modules/billing/entitlement";
import { notifyLowStockIfNeeded } from "~/modules/notification/service";
import type {
  AdjustStockInput,
  ListMovementsInput,
  ListStockInput,
} from "~/modules/inventory/schemas";

export async function createStockBalancesForOutlet(
  tx: TransactionClient,
  input: { merchantId: string; outletId: string; productIds?: string[] },
): Promise<void> {
  const products = await tx.product.findMany({
    where: {
      merchantId: input.merchantId,
      deletedAt: null,
      trackStock: true,
      ...(input.productIds ? { id: { in: input.productIds } } : {}),
    },
    select: { id: true },
  });

  if (products.length === 0) return;

  await tx.stockBalance.createMany({
    data: products.map((product) => ({
      merchantId: input.merchantId,
      outletId: input.outletId,
      productId: product.id,
    })),
    skipDuplicates: true,
  });
}

export async function createStockBalancesForProduct(
  tx: TransactionClient,
  input: { merchantId: string; productId: string },
): Promise<void> {
  const outlets = await tx.outlet.findMany({
    where: { merchantId: input.merchantId, deletedAt: null },
    select: { id: true },
  });

  if (outlets.length === 0) return;

  await tx.stockBalance.createMany({
    data: outlets.map((outlet) => ({
      merchantId: input.merchantId,
      outletId: outlet.id,
      productId: input.productId,
    })),
    skipDuplicates: true,
  });
}

export async function applyInitialStock(
  tx: TransactionClient,
  input: {
    merchantId: string;
    outletId: string;
    productId: string;
    qty: string;
    createdByUserId: string;
  },
): Promise<void> {
  await tx.stockBalance.upsert({
    where: {
      outletId_productId: {
        outletId: input.outletId,
        productId: input.productId,
      },
    },
    update: {},
    create: {
      merchantId: input.merchantId,
      outletId: input.outletId,
      productId: input.productId,
      qtyOnHand: "0",
    },
  });

  const updated = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
    UPDATE "r_stock_balance"
    SET "qty_on_hand" = "qty_on_hand" + ${input.qty}::numeric, "updated_at" = NOW()
    WHERE "outlet_id" = ${input.outletId} AND "product_id" = ${input.productId}
    RETURNING "qty_on_hand"
  `;
  const balanceAfter = String(updated[0]?.qty_on_hand ?? input.qty);

  await tx.stockMovement.create({
    data: {
      merchantId: input.merchantId,
      outletId: input.outletId,
      productId: input.productId,
      type: "OPENING",
      qty: input.qty,
      balanceAfter,
      referenceType: "PRODUCT_CREATE",
      notes: "Stok awal produk",
      createdByUserId: input.createdByUserId,
    },
  });
}

export async function listStockBalances(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: ListStockInput;
}) {
  const { merchantId, allowedOutletIds, input } = params;
  const outletId = input.outletId;

  if (
    outletId &&
    allowedOutletIds !== null &&
    !allowedOutletIds.includes(outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }

  const balances = await db.stockBalance.findMany({
    where: {
      merchantId,
      ...(outletId
        ? { outletId }
        : allowedOutletIds !== null
          ? { outletId: { in: allowedOutletIds } }
          : {}),
      product: {
        deletedAt: null,
        ...(input.search
          ? {
              OR: [
                { name: { contains: input.search, mode: "insensitive" } },
                { sku: { contains: input.search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
    },
    include: {
      product: {
        select: {
          id: true,
          name: true,
          sku: true,
          unit: true,
          minStock: true,
          trackStock: true,
          isActive: true,
        },
      },
      outlet: { select: { id: true, name: true, code: true } },
    },
    orderBy: [{ outlet: { name: "asc" } }, { product: { name: "asc" } }],
  });

  const mapped = balances.map((balance) => {
    const isLowStock =
      Number(balance.product.minStock) > 0 &&
      Number(balance.qtyOnHand) <= Number(balance.product.minStock);
    return {
      id: balance.id,
      outletId: balance.outletId,
      outletName: balance.outlet.name,
      outletCode: balance.outlet.code,
      productId: balance.productId,
      productName: balance.product.name,
      productSku: balance.product.sku,
      unit: balance.product.unit,
      qtyOnHand: balance.qtyOnHand.toString(),
      minStock: balance.product.minStock.toString(),
      trackStock: balance.product.trackStock,
      isActive: balance.product.isActive,
      isLowStock,
      updatedAt: balance.updatedAt,
    };
  });

  const filtered = input.lowStockOnly
    ? mapped.filter((balance) => balance.isLowStock)
    : mapped;
  const total = filtered.length;
  const start = (input.page - 1) * input.pageSize;

  return {
    items: filtered.slice(start, start + input.pageSize),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function listStockMovements(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: ListMovementsInput;
}) {
  const { merchantId, allowedOutletIds, input } = params;
  const outletId = input.outletId;

  if (
    outletId &&
    allowedOutletIds !== null &&
    !allowedOutletIds.includes(outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }

  const where = {
    merchantId,
    ...(outletId
      ? { outletId }
      : allowedOutletIds !== null
        ? { outletId: { in: allowedOutletIds } }
        : {}),
    ...(input.productId ? { productId: input.productId } : {}),
  };

  const [items, total] = await Promise.all([
    db.stockMovement.findMany({
      where,
      include: {
        product: { select: { id: true, name: true, sku: true } },
        outlet: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.stockMovement.count({ where }),
  ]);

  return {
    items: items.map((movement) => ({
      id: movement.id,
      type: movement.type,
      qty: movement.qty.toString(),
      balanceAfter: movement.balanceAfter.toString(),
      notes: movement.notes,
      referenceType: movement.referenceType,
      productId: movement.productId,
      productName: movement.product.name,
      productSku: movement.product.sku,
      outletId: movement.outletId,
      outletName: movement.outlet.name,
      createdByUserId: movement.createdByUserId,
      createdByName: movement.createdBy.name,
      createdAt: movement.createdAt,
    })),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export type StockMovementLine = {
  productId: string;
  qty: string;
  unitCost?: string;
};

function aggregateStockLines(lines: StockMovementLine[]) {
  const map = new Map<string, { qty: Prisma.Decimal; unitCost?: string }>();
  for (const line of lines) {
    const existing = map.get(line.productId);
    const qty = new Prisma.Decimal(line.qty);
    map.set(line.productId, {
      qty: existing ? existing.qty.plus(qty) : qty,
      unitCost: line.unitCost ?? existing?.unitCost,
    });
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export async function consumeStockForSale(
  tx: TransactionClient,
  input: {
    merchantId: string;
    outletId: string;
    userId: string;
    saleId: string;
    items: StockMovementLine[];
  },
): Promise<void> {
  const grouped = aggregateStockLines(input.items);

  for (const [productId, line] of grouped) {
    const locked = await tx.$queryRaw<
      Array<{ qty_on_hand: unknown }>
    >`SELECT "qty_on_hand" FROM "r_stock_balance"
      WHERE "outlet_id" = ${input.outletId} AND "product_id" = ${productId}
      FOR UPDATE`;
    const qtyOnHand = new Prisma.Decimal(String(locked[0]?.qty_on_hand ?? "0"));

    if (!locked[0] || qtyOnHand.lt(line.qty)) {
      throw new AppError("INSUFFICIENT_STOCK", `Stok produk tidak mencukupi`, {
        httpStatus: 409,
        details: {
          productId,
          currentQty: qtyOnHand.toString(),
          requestedQty: line.qty.toString(),
        },
      });
    }

    const updated = await tx.$queryRaw<
      Array<{ qty_on_hand: unknown }>
    >`UPDATE "r_stock_balance"
      SET "qty_on_hand" = "qty_on_hand" - ${line.qty.toString()}::numeric,
          "updated_at" = NOW()
      WHERE "outlet_id" = ${input.outletId} AND "product_id" = ${productId}
      RETURNING "qty_on_hand"`;

    await tx.stockMovement.create({
      data: {
        merchantId: input.merchantId,
        outletId: input.outletId,
        productId,
        type: "SALE",
        qty: `-${line.qty.toString()}`,
        balanceAfter: String(updated[0]?.qty_on_hand ?? "0"),
        unitCost: line.unitCost ?? null,
        referenceType: "SALE",
        referenceId: input.saleId,
        createdByUserId: input.userId,
      },
    });
  }
}

export async function restockForSale(
  tx: TransactionClient,
  input: {
    merchantId: string;
    outletId: string;
    userId: string;
    referenceId: string;
    movementType: "SALE_VOID" | "SALE_REFUND";
    items: StockMovementLine[];
  },
): Promise<void> {
  const grouped = aggregateStockLines(input.items);

  for (const [productId, line] of grouped) {
    await tx.stockBalance.upsert({
      where: {
        outletId_productId: {
          outletId: input.outletId,
          productId,
        },
      },
      update: {},
      create: {
        merchantId: input.merchantId,
        outletId: input.outletId,
        productId,
      },
    });

    const updated = await tx.$queryRaw<
      Array<{ qty_on_hand: unknown }>
    >`UPDATE "r_stock_balance"
      SET "qty_on_hand" = "qty_on_hand" + ${line.qty.toString()}::numeric,
          "updated_at" = NOW()
      WHERE "outlet_id" = ${input.outletId} AND "product_id" = ${productId}
      RETURNING "qty_on_hand"`;

    await tx.stockMovement.create({
      data: {
        merchantId: input.merchantId,
        outletId: input.outletId,
        productId,
        type: input.movementType,
        qty: line.qty.toString(),
        balanceAfter: String(updated[0]?.qty_on_hand ?? "0"),
        unitCost: line.unitCost ?? null,
        referenceType:
          input.movementType === "SALE_VOID" ? "SALE_VOID" : "REFUND",
        referenceId: input.referenceId,
        createdByUserId: input.userId,
      },
    });
  }
}

export async function adjustStock(params: {
  merchantId: string;
  outletId: string;
  userId: string;
  headers: Headers;
  input: AdjustStockInput;
}) {
  const { merchantId, outletId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const product = await tx.product.findFirst({
      where: { id: input.productId, merchantId, deletedAt: null },
      select: { id: true, name: true, sku: true, trackStock: true },
    });

    if (!product) {
      throw new AppError("NOT_FOUND", "Produk tidak ditemukan", {
        httpStatus: 404,
      });
    }

    if (!product.trackStock) {
      throw new AppError("STOCK_NOT_TRACKED", "Produk ini tidak melacak stok");
    }

    await tx.stockBalance.upsert({
      where: {
        outletId_productId: { outletId, productId: product.id },
      },
      update: {},
      create: {
        merchantId,
        outletId,
        productId: product.id,
      },
    });

    const locked = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
      SELECT "qty_on_hand" FROM "r_stock_balance"
      WHERE "outlet_id" = ${outletId} AND "product_id" = ${product.id}
      FOR UPDATE
    `;
    const qtyBefore = String(locked[0]?.qty_on_hand ?? "0");
    const signedQty =
      input.type === "ADJUSTMENT_IN" ? input.qty : `-${input.qty}`;

    const updated = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
      UPDATE "r_stock_balance"
      SET "qty_on_hand" = "qty_on_hand" + ${signedQty}::numeric, "updated_at" = NOW()
      WHERE "outlet_id" = ${outletId}
        AND "product_id" = ${product.id}
        AND ("qty_on_hand" + ${signedQty}::numeric) >= 0
      RETURNING "qty_on_hand"
    `;

    if (!updated[0]) {
      throw new AppError(
        "INSUFFICIENT_STOCK",
        `Stok ${product.name} tidak mencukupi`,
        {
          httpStatus: 409,
          details: {
            productId: product.id,
            productName: product.name,
            currentQty: qtyBefore,
            requestedQty: input.qty,
          },
        },
      );
    }

    const qtyAfter = String(updated[0].qty_on_hand);
    const notes = input.notes
      ? `${input.reason} - ${input.notes}`
      : input.reason;

    const movement = await tx.stockMovement.create({
      data: {
        merchantId,
        outletId,
        productId: product.id,
        type: input.type,
        qty: signedQty,
        balanceAfter: qtyAfter,
        referenceType: "ADJUSTMENT",
        notes,
        createdByUserId: userId,
      },
    });

    await notifyLowStockIfNeeded(tx, {
      merchantId,
      outletId,
      productIds: [product.id],
    });

    await recordActivity(tx, {
      merchantId,
      outletId,
      type: "PRODUCT_STOCK_ADJUSTED",
      description: `Stok ${product.name} disesuaikan (${signedQty})`,
      metadata: {
        productId: product.id,
        qtyBefore,
        qtyAfter,
        reason: input.reason,
      },
      actorUserId: userId,
      productId: product.id,
    });

    await recordAudit(tx, {
      merchantId,
      outletId,
      actorUserId: userId,
      action: "stock.adjusted",
      entityType: "StockMovement",
      entityId: movement.id,
      beforeData: { qtyOnHand: qtyBefore },
      afterData: {
        qtyOnHand: qtyAfter,
        type: input.type,
        reason: input.reason,
      },
      headers,
    });

    return {
      movementId: movement.id,
      productId: product.id,
      qtyBefore,
      qtyAfter,
    };
  });
}
