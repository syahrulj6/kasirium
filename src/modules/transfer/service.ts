import { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";
import {
  withTransaction,
  type TransactionClient,
} from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { assertWritable } from "~/modules/billing/entitlement";
import {
  notifyLowStockIfNeeded,
  createNotification,
} from "~/modules/notification/service";

const D = Prisma.Decimal;

async function nextTransferNo(
  tx: TransactionClient,
  merchantId: string,
  fromCode: string,
  toCode: string,
  date: Date,
) {
  const dateKey = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, "0")}${String(date.getUTCDate()).padStart(2, "0")}`;
  const lockKey = `transfer:${merchantId}:${dateKey}`;
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
  const prefix = `TR/${fromCode}-${toCode}/${dateKey}/`;
  const last = await tx.stockTransfer.findFirst({
    where: { merchantId, transferNo: { startsWith: prefix } },
    orderBy: { transferNo: "desc" },
    select: { transferNo: true },
  });
  const lastSeq = last ? Number(last.transferNo.split("/").pop()) || 0 : 0;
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

const transferInclude = {
  fromOutlet: { select: { id: true, name: true, code: true } },
  toOutlet: { select: { id: true, name: true, code: true } },
  createdBy: { select: { id: true, name: true } },
  items: {
    include: {
      product: { select: { id: true, name: true, sku: true, unit: true } },
    },
  },
} satisfies Prisma.StockTransferInclude;

type TransferWithRelations = Prisma.StockTransferGetPayload<{
  include: typeof transferInclude;
}>;

function mapTransfer(transfer: TransferWithRelations) {
  return {
    id: transfer.id,
    transferNo: transfer.transferNo,
    status: transfer.status,
    fromOutletId: transfer.fromOutletId,
    fromOutletName: transfer.fromOutlet.name,
    fromOutletCode: transfer.fromOutlet.code,
    toOutletId: transfer.toOutletId,
    toOutletName: transfer.toOutlet.name,
    toOutletCode: transfer.toOutlet.code,
    createdByName: transfer.createdBy.name,
    notes: transfer.notes,
    sentAt: transfer.sentAt,
    receivedAt: transfer.receivedAt,
    createdAt: transfer.createdAt,
    items: transfer.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productName: item.product.name,
      productSku: item.product.sku,
      unit: item.product.unit,
      qty: item.qty.toString(),
      qtyReceived: item.qtyReceived.toString(),
    })),
  };
}

export async function createTransfer(params: {
  merchantId: string;
  userId: string;
  allowedOutletIds: string[] | null;
  headers: Headers;
  input: {
    fromOutletId: string;
    toOutletId: string;
    notes?: string;
    items: Array<{ productId: string; qty: string }>;
  };
}) {
  const { merchantId, userId, allowedOutletIds, headers, input } = params;
  await assertWritable(merchantId);

  if (input.fromOutletId === input.toOutletId) {
    throw new AppError("BAD_REQUEST", "Outlet asal dan tujuan harus berbeda");
  }
  assertOutletAccess(allowedOutletIds, input.fromOutletId);
  assertOutletAccess(allowedOutletIds, input.toOutletId);

  return withTransaction(async (tx) => {
    const outlets = await tx.outlet.findMany({
      where: {
        merchantId,
        deletedAt: null,
        isActive: true,
        id: { in: [input.fromOutletId, input.toOutletId] },
      },
      select: { id: true, code: true },
    });
    if (outlets.length !== 2) {
      throw new AppError(
        "NOT_FOUND",
        "Outlet tidak ditemukan atau tidak aktif",
        {
          httpStatus: 404,
        },
      );
    }
    const fromOutlet = outlets.find((o) => o.id === input.fromOutletId)!;
    const toOutlet = outlets.find((o) => o.id === input.toOutletId)!;

    const productIds = [...new Set(input.items.map((item) => item.productId))];
    const products = await tx.product.findMany({
      where: {
        id: { in: productIds },
        merchantId,
        deletedAt: null,
        trackStock: true,
      },
      select: { id: true, name: true },
    });
    if (products.length !== productIds.length) {
      throw new AppError(
        "NOT_FOUND",
        "Ada produk yang tidak ditemukan atau tidak melacak stok",
        { httpStatus: 404 },
      );
    }

    const transferNo = await nextTransferNo(
      tx,
      merchantId,
      fromOutlet.code,
      toOutlet.code,
      new Date(),
    );

    const transfer = await tx.stockTransfer.create({
      data: {
        merchantId,
        fromOutletId: fromOutlet.id,
        toOutletId: toOutlet.id,
        transferNo,
        status: "DRAFT",
        notes: input.notes ?? null,
        createdByUserId: userId,
        items: {
          create: input.items.map((item) => ({
            productId: item.productId,
            qty: item.qty,
          })),
        },
      },
    });

    await recordAudit(tx, {
      merchantId,
      outletId: fromOutlet.id,
      actorUserId: userId,
      action: "transfer.created",
      entityType: "StockTransfer",
      entityId: transfer.id,
      afterData: {
        transferNo,
        fromOutletId: fromOutlet.id,
        toOutletId: toOutlet.id,
      },
      headers,
    });

    return { id: transfer.id, transferNo };
  });
}

export async function sendTransfer(params: {
  merchantId: string;
  transferId: string;
  userId: string;
  allowedOutletIds: string[] | null;
  headers: Headers;
}) {
  const { merchantId, transferId, userId, allowedOutletIds, headers } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const transfer = await tx.stockTransfer.findFirst({
      where: { id: transferId, merchantId },
      include: { items: true },
    });
    if (!transfer) {
      throw new AppError("NOT_FOUND", "Transfer tidak ditemukan", {
        httpStatus: 404,
      });
    }
    assertOutletAccess(allowedOutletIds, transfer.fromOutletId);
    if (transfer.status !== "DRAFT") {
      throw new AppError("CONFLICT", "Transfer tidak dapat dikirim", {
        httpStatus: 409,
      });
    }

    const items = [...transfer.items].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );

    for (const item of items) {
      const locked = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
        SELECT "qty_on_hand" FROM "r_stock_balance"
        WHERE "outlet_id" = ${transfer.fromOutletId}
          AND "product_id" = ${item.productId}
        FOR UPDATE
      `;
      const current = new D(String(locked[0]?.qty_on_hand ?? "0"));
      if (!locked[0] || current.lt(item.qty)) {
        throw new AppError(
          "INSUFFICIENT_STOCK",
          "Stok outlet asal tidak mencukupi untuk transfer",
          {
            httpStatus: 409,
            details: {
              productId: item.productId,
              currentQty: current.toString(),
              requestedQty: item.qty.toString(),
            },
          },
        );
      }

      const updated = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
        UPDATE "r_stock_balance"
        SET "qty_on_hand" = "qty_on_hand" - ${item.qty.toString()}::numeric,
            "updated_at" = NOW()
        WHERE "outlet_id" = ${transfer.fromOutletId}
          AND "product_id" = ${item.productId}
        RETURNING "qty_on_hand"
      `;

      await tx.stockMovement.create({
        data: {
          merchantId,
          outletId: transfer.fromOutletId,
          productId: item.productId,
          type: "TRANSFER_OUT",
          qty: item.qty.negated(),
          balanceAfter: String(updated[0]?.qty_on_hand ?? "0"),
          referenceType: "STOCK_TRANSFER",
          referenceId: transfer.id,
          notes: `Transfer keluar ${transfer.transferNo}`,
          createdByUserId: userId,
        },
      });
    }

    await tx.stockTransfer.update({
      where: { id: transfer.id },
      data: { status: "IN_TRANSIT", sentAt: new Date() },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: transfer.fromOutletId,
      type: "PRODUCT_STOCK_ADJUSTED",
      description: `Transfer ${transfer.transferNo} dikirim`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId: transfer.fromOutletId,
      actorUserId: userId,
      action: "transfer.sent",
      entityType: "StockTransfer",
      entityId: transfer.id,
      beforeData: { status: "DRAFT" },
      afterData: { status: "IN_TRANSIT" },
      headers,
    });

    await notifyLowStockIfNeeded(tx, {
      merchantId,
      outletId: transfer.fromOutletId,
      productIds: items.map((item) => item.productId),
    });

    return { id: transfer.id, status: "IN_TRANSIT" as const };
  });
}

export async function receiveTransfer(params: {
  merchantId: string;
  transferId: string;
  userId: string;
  allowedOutletIds: string[] | null;
  headers: Headers;
  input: { items?: Array<{ transferItemId: string; qtyReceived: string }> };
}) {
  const { merchantId, transferId, userId, allowedOutletIds, headers, input } =
    params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const transfer = await tx.stockTransfer.findFirst({
      where: { id: transferId, merchantId },
      include: { items: true },
    });
    if (!transfer) {
      throw new AppError("NOT_FOUND", "Transfer tidak ditemukan", {
        httpStatus: 404,
      });
    }
    assertOutletAccess(allowedOutletIds, transfer.toOutletId);
    if (transfer.status !== "IN_TRANSIT" && transfer.status !== "PARTIAL") {
      throw new AppError("CONFLICT", "Transfer tidak dalam status dikirim", {
        httpStatus: 409,
      });
    }

    const itemById = new Map(transfer.items.map((item) => [item.id, item]));
    const receivedEntries =
      input.items && input.items.length > 0
        ? input.items.map((entry) => {
            const item = itemById.get(entry.transferItemId);
            if (!item) {
              throw new AppError("NOT_FOUND", "Item transfer tidak ditemukan", {
                httpStatus: 404,
              });
            }
            const remaining = item.qty.minus(item.qtyReceived);
            const qty = new D(entry.qtyReceived);
            if (qty.lt(0) || qty.gt(remaining)) {
              throw new AppError(
                "BAD_REQUEST",
                "Qty diterima melebihi sisa qty transfer",
              );
            }
            return { item, qty };
          })
        : transfer.items.map((item) => ({
            item,
            qty: item.qty.minus(item.qtyReceived),
          }));

    const grouped = new Map<string, Prisma.Decimal>();
    for (const entry of receivedEntries) {
      if (entry.qty.lte(0)) continue;
      const existing = grouped.get(entry.item.productId);
      grouped.set(
        entry.item.productId,
        existing ? existing.plus(entry.qty) : entry.qty,
      );
      await tx.stockTransferItem.update({
        where: { id: entry.item.id },
        data: { qtyReceived: { increment: entry.qty } },
      });
    }

    const sorted = [...grouped.entries()].sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [productId, qty] of sorted) {
      await tx.stockBalance.upsert({
        where: {
          outletId_productId: {
            outletId: transfer.toOutletId,
            productId,
          },
        },
        update: {},
        create: {
          merchantId,
          outletId: transfer.toOutletId,
          productId,
        },
      });

      const updated = await tx.$queryRaw<Array<{ qty_on_hand: unknown }>>`
        UPDATE "r_stock_balance"
        SET "qty_on_hand" = "qty_on_hand" + ${qty.toString()}::numeric,
            "updated_at" = NOW()
        WHERE "outlet_id" = ${transfer.toOutletId}
          AND "product_id" = ${productId}
        RETURNING "qty_on_hand"
      `;

      await tx.stockMovement.create({
        data: {
          merchantId,
          outletId: transfer.toOutletId,
          productId,
          type: "TRANSFER_IN",
          qty: qty.toString(),
          balanceAfter: String(updated[0]?.qty_on_hand ?? "0"),
          referenceType: "STOCK_TRANSFER",
          referenceId: transfer.id,
          notes: `Transfer masuk ${transfer.transferNo}`,
          createdByUserId: userId,
        },
      });
    }

    const refreshed = await tx.stockTransferItem.findMany({
      where: { transferId: transfer.id },
    });
    const allReceived = refreshed.every((item) =>
      item.qtyReceived.gte(item.qty),
    );
    const nextStatus = allReceived ? "RECEIVED" : "PARTIAL";

    await tx.stockTransfer.update({
      where: { id: transfer.id },
      data: { status: nextStatus, receivedAt: new Date() },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: transfer.toOutletId,
      type: "PRODUCT_STOCK_ADJUSTED",
      description: `Transfer ${transfer.transferNo} diterima`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId: transfer.toOutletId,
      actorUserId: userId,
      action: "transfer.received",
      entityType: "StockTransfer",
      entityId: transfer.id,
      beforeData: { status: "IN_TRANSIT" },
      afterData: { status: nextStatus },
      headers,
    });
    await createNotification(tx, {
      merchantId,
      userId: transfer.createdByUserId,
      type: "TRANSFER_RECEIVED",
      title: `Transfer ${transfer.transferNo} diterima`,
      body: `Transfer ${transfer.transferNo} telah diterima (${nextStatus}).`,
    });

    return { id: transfer.id, status: nextStatus };
  });
}

export async function cancelTransfer(params: {
  merchantId: string;
  transferId: string;
  userId: string;
  allowedOutletIds: string[] | null;
  headers: Headers;
}) {
  const { merchantId, transferId, userId, allowedOutletIds, headers } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const transfer = await tx.stockTransfer.findFirst({
      where: { id: transferId, merchantId },
    });
    if (!transfer) {
      throw new AppError("NOT_FOUND", "Transfer tidak ditemukan", {
        httpStatus: 404,
      });
    }
    assertOutletAccess(allowedOutletIds, transfer.fromOutletId);
    if (transfer.status !== "DRAFT") {
      throw new AppError(
        "CONFLICT",
        "Hanya transfer berstatus draft yang dapat dibatalkan",
        { httpStatus: 409 },
      );
    }

    await tx.stockTransfer.update({
      where: { id: transfer.id },
      data: { status: "CANCELED" },
    });
    await recordAudit(tx, {
      merchantId,
      outletId: transfer.fromOutletId,
      actorUserId: userId,
      action: "transfer.canceled",
      entityType: "StockTransfer",
      entityId: transfer.id,
      beforeData: { status: "DRAFT" },
      afterData: { status: "CANCELED" },
      headers,
    });
    return { id: transfer.id };
  });
}

export async function listTransfers(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: {
    status?: "DRAFT" | "IN_TRANSIT" | "RECEIVED" | "PARTIAL" | "CANCELED";
    fromOutletId?: string;
    toOutletId?: string;
    page: number;
    pageSize: number;
  };
}) {
  const { merchantId, allowedOutletIds, input } = params;
  const statusFilter = input.status;
  const where: Prisma.StockTransferWhereInput = {
    merchantId,
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(input.fromOutletId ? { fromOutletId: input.fromOutletId } : {}),
    ...(input.toOutletId ? { toOutletId: input.toOutletId } : {}),
    ...(allowedOutletIds !== null
      ? {
          OR: [
            { fromOutletId: { in: allowedOutletIds } },
            { toOutletId: { in: allowedOutletIds } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.stockTransfer.findMany({
      where,
      include: transferInclude,
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.stockTransfer.count({ where }),
  ]);

  return {
    items: items.map(mapTransfer),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getTransfer(params: {
  merchantId: string;
  transferId: string;
  allowedOutletIds: string[] | null;
}) {
  const transfer = await db.stockTransfer.findFirst({
    where: { id: params.transferId, merchantId: params.merchantId },
    include: transferInclude,
  });
  if (!transfer) {
    throw new AppError("NOT_FOUND", "Transfer tidak ditemukan", {
      httpStatus: 404,
    });
  }
  if (
    params.allowedOutletIds !== null &&
    !params.allowedOutletIds.includes(transfer.fromOutletId) &&
    !params.allowedOutletIds.includes(transfer.toOutletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke transfer ini", {
      httpStatus: 403,
    });
  }
  return mapTransfer(transfer);
}
