import type { Prisma } from "~/generated/prisma/client";

export async function createNotification(
  tx: Prisma.TransactionClient,
  params: {
    merchantId: string;
    userId?: string | null;
    type: string;
    title: string;
    body: string;
  },
) {
  return tx.notification.create({
    data: {
      merchantId: params.merchantId,
      userId: params.userId ?? null,
      type: params.type,
      title: params.title,
      body: params.body,
    },
  });
}

export async function notifyLowStockIfNeeded(
  tx: Prisma.TransactionClient,
  params: {
    merchantId: string;
    outletId: string;
    productIds: string[];
  },
) {
  if (params.productIds.length === 0) return;
  const uniqueIds = [...new Set(params.productIds)];

  const balances = await tx.stockBalance.findMany({
    where: {
      merchantId: params.merchantId,
      outletId: params.outletId,
      productId: { in: uniqueIds },
      product: { trackStock: true, deletedAt: null },
    },
    include: {
      product: { select: { name: true, minStock: true, sku: true } },
      outlet: { select: { name: true } },
    },
  });

  for (const balance of balances) {
    if (balance.product.minStock.lte(0)) continue;
    if (balance.qtyOnHand.gt(balance.product.minStock)) continue;

    await createNotification(tx, {
      merchantId: params.merchantId,
      userId: null,
      type: "LOW_STOCK",
      title: `Stok rendah: ${balance.product.name}`,
      body: `${balance.product.name} (${balance.product.sku}) di ${balance.outlet.name} tersisa ${balance.qtyOnHand.toString()} (min ${balance.product.minStock.toString()}).`,
    });
  }
}
