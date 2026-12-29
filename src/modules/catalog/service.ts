import type { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";
import { withTransaction } from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { assertWritable } from "~/modules/billing/entitlement";
import {
  applyInitialStock,
  createStockBalancesForProduct,
} from "~/modules/inventory/service";
import { saveProductImage } from "~/server/storage/driver";
import type {
  CreateProductInput,
  ListProductsInput,
  UpdateProductInput,
} from "~/modules/catalog/schemas";

export async function listCategories(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
}) {
  const categories = await db.category.findMany({
    where: {
      merchantId: params.merchantId,
      ...(params.allowedOutletIds !== null
        ? {
            OR: [
              { outletId: null },
              { outletId: { in: params.allowedOutletIds } },
            ],
          }
        : {}),
    },
    include: { _count: { select: { products: true } } },
    orderBy: { name: "asc" },
  });

  return categories.map((category) => ({
    id: category.id,
    name: category.name,
    outletId: category.outletId,
    isActive: category.isActive,
    productCount: category._count.products,
  }));
}

export async function createCategory(params: {
  merchantId: string;
  outletId?: string;
  name: string;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    if (params.outletId) {
      const outlet = await tx.outlet.findFirst({
        where: {
          id: params.outletId,
          merchantId: params.merchantId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!outlet) {
        throw new AppError("NOT_FOUND", "Outlet tidak ditemukan", {
          httpStatus: 404,
        });
      }
    }

    const existing = await tx.category.findUnique({
      where: {
        merchantId_name: {
          merchantId: params.merchantId,
          name: params.name,
        },
      },
      select: { id: true },
    });
    if (existing) {
      throw new AppError(
        "CONFLICT",
        "Kategori dengan nama tersebut sudah ada",
        {
          httpStatus: 409,
        },
      );
    }

    const category = await tx.category.create({
      data: {
        merchantId: params.merchantId,
        outletId: params.outletId ?? null,
        name: params.name,
      },
    });

    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "category.created",
      entityType: "Category",
      entityId: category.id,
      afterData: { name: category.name },
      headers: params.headers,
    });

    return category;
  });
}

export async function updateCategory(params: {
  merchantId: string;
  categoryId: string;
  name?: string;
  isActive?: boolean;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const existing = await tx.category.findFirst({
      where: { id: params.categoryId, merchantId: params.merchantId },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Kategori tidak ditemukan", {
        httpStatus: 404,
      });
    }

    if (params.name && params.name !== existing.name) {
      const duplicate = await tx.category.findUnique({
        where: {
          merchantId_name: {
            merchantId: params.merchantId,
            name: params.name,
          },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError(
          "CONFLICT",
          "Kategori dengan nama tersebut sudah ada",
          { httpStatus: 409 },
        );
      }
    }

    const updated = await tx.category.update({
      where: { id: existing.id },
      data: {
        ...(params.name !== undefined ? { name: params.name } : {}),
        ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
      },
    });

    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "category.updated",
      entityType: "Category",
      entityId: existing.id,
      beforeData: { name: existing.name, isActive: existing.isActive },
      afterData: { name: updated.name, isActive: updated.isActive },
      headers: params.headers,
    });

    return updated;
  });
}

const productInclude = {
  category: { select: { id: true, name: true } },
  tax: { select: { id: true, name: true, rate: true, isInclusive: true } },
  stockBalances: {
    include: { outlet: { select: { id: true, name: true, code: true } } },
  },
} satisfies Prisma.ProductInclude;

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: typeof productInclude;
}>;

function mapProduct(product: ProductWithRelations, canSeeCost: boolean) {
  return {
    id: product.id,
    sku: product.sku,
    barcode: product.barcode,
    name: product.name,
    description: product.description,
    unit: product.unit,
    price: product.price.toString(),
    costPrice: canSeeCost ? product.costPrice.toString() : null,
    categoryId: product.categoryId,
    category: product.category,
    taxId: product.taxId,
    tax: product.tax,
    imageUrl: product.imageUrl,
    trackStock: product.trackStock,
    isSellable: product.isSellable,
    isActive: product.isActive,
    minStock: product.minStock.toString(),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    stockBalances: product.stockBalances.map((balance) => ({
      outletId: balance.outletId,
      outletName: balance.outlet.name,
      outletCode: balance.outlet.code,
      qtyOnHand: balance.qtyOnHand.toString(),
    })),
  };
}

async function assertCategoryAndTax(
  tx: Prisma.TransactionClient,
  input: {
    merchantId: string;
    categoryId?: string | null;
    taxId?: string | null;
  },
) {
  if (input.categoryId) {
    const category = await tx.category.findFirst({
      where: { id: input.categoryId, merchantId: input.merchantId },
      select: { id: true },
    });
    if (!category) {
      throw new AppError("NOT_FOUND", "Kategori tidak ditemukan", {
        httpStatus: 404,
      });
    }
  }
  if (input.taxId) {
    const tax = await tx.tax.findFirst({
      where: { id: input.taxId, merchantId: input.merchantId },
      select: { id: true },
    });
    if (!tax) {
      throw new AppError("NOT_FOUND", "Pajak tidak ditemukan", {
        httpStatus: 404,
      });
    }
  }
}

export async function listProducts(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  canSeeCost: boolean;
  input: ListProductsInput;
}) {
  const { merchantId, input } = params;

  const where: Prisma.ProductWhereInput = {
    merchantId,
    deletedAt: null,
    ...(input.includeInactive ? {} : { isActive: true }),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.search
      ? {
          OR: [
            { name: { contains: input.search, mode: "insensitive" } },
            { sku: { contains: input.search, mode: "insensitive" } },
            { barcode: { contains: input.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.product.findMany({
      where,
      include: productInclude,
      orderBy: { name: "asc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.product.count({ where }),
  ]);

  return {
    items: items.map((product) => mapProduct(product, params.canSeeCost)),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getProduct(params: {
  merchantId: string;
  productId: string;
  canSeeCost: boolean;
}) {
  const product = await db.product.findFirst({
    where: {
      id: params.productId,
      merchantId: params.merchantId,
      deletedAt: null,
    },
    include: productInclude,
  });

  if (!product) {
    throw new AppError("NOT_FOUND", "Produk tidak ditemukan", {
      httpStatus: 404,
    });
  }

  return mapProduct(product, params.canSeeCost);
}

export async function createProduct(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: CreateProductInput;
}) {
  const { merchantId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    await assertCategoryAndTax(tx, {
      merchantId,
      categoryId: input.categoryId,
      taxId: input.taxId,
    });

    const duplicate = await tx.product.findFirst({
      where: {
        merchantId,
        OR: [
          { sku: input.sku },
          ...(input.barcode ? [{ barcode: input.barcode }] : []),
        ],
      },
      select: { id: true, sku: true, barcode: true },
    });
    if (duplicate) {
      throw new AppError(
        "CONFLICT",
        duplicate.sku === input.sku
          ? "SKU sudah digunakan"
          : "Barcode sudah digunakan",
        { httpStatus: 409 },
      );
    }

    const product = await tx.product.create({
      data: {
        merchantId,
        sku: input.sku,
        barcode: input.barcode ?? null,
        name: input.name,
        description: input.description ?? null,
        unit: input.unit,
        price: input.price,
        costPrice: input.costPrice,
        categoryId: input.categoryId ?? null,
        taxId: input.taxId ?? null,
        trackStock: input.trackStock,
        isSellable: input.isSellable,
        isActive: input.isActive,
        minStock: input.minStock,
      },
    });

    if (input.trackStock) {
      await createStockBalancesForProduct(tx, {
        merchantId,
        productId: product.id,
      });

      if (input.initialStock && Number(input.initialStock) > 0) {
        let outletId = input.initialOutletId;
        if (outletId) {
          const outlet = await tx.outlet.findFirst({
            where: { id: outletId, merchantId, deletedAt: null },
            select: { id: true },
          });
          if (!outlet) {
            throw new AppError("NOT_FOUND", "Outlet tidak ditemukan", {
              httpStatus: 404,
            });
          }
        } else {
          const outlet = await tx.outlet.findFirst({
            where: { merchantId, deletedAt: null, isActive: true },
            orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
            select: { id: true },
          });
          if (!outlet) {
            throw new AppError(
              "BAD_REQUEST",
              "Tambahkan outlet terlebih dahulu sebelum mengisi stok awal",
            );
          }
          outletId = outlet.id;
        }

        await applyInitialStock(tx, {
          merchantId,
          outletId,
          productId: product.id,
          qty: input.initialStock,
          createdByUserId: userId,
        });
      }
    }

    await recordActivity(tx, {
      merchantId,
      type: "PRODUCT_CREATED",
      description: `Produk ${product.name} dibuat`,
      actorUserId: userId,
      productId: product.id,
    });
    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "product.created",
      entityType: "Product",
      entityId: product.id,
      afterData: {
        sku: product.sku,
        name: product.name,
        price: product.price.toString(),
        costPrice: product.costPrice.toString(),
      },
      headers,
    });

    return { id: product.id };
  });
}

export async function updateProduct(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: UpdateProductInput;
}) {
  const { merchantId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const existing = await tx.product.findFirst({
      where: { id: input.productId, merchantId, deletedAt: null },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Produk tidak ditemukan", {
        httpStatus: 404,
      });
    }

    await assertCategoryAndTax(tx, {
      merchantId,
      categoryId: input.categoryId,
      taxId: input.taxId,
    });

    if (input.sku && input.sku !== existing.sku) {
      const duplicate = await tx.product.findFirst({
        where: { merchantId, sku: input.sku, id: { not: existing.id } },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError("CONFLICT", "SKU sudah digunakan", {
          httpStatus: 409,
        });
      }
    }
    if (input.barcode && input.barcode !== existing.barcode) {
      const duplicate = await tx.product.findFirst({
        where: { merchantId, barcode: input.barcode, id: { not: existing.id } },
        select: { id: true },
      });
      if (duplicate) {
        throw new AppError("CONFLICT", "Barcode sudah digunakan", {
          httpStatus: 409,
        });
      }
    }

    const updated = await tx.product.update({
      where: { id: existing.id },
      data: {
        ...(input.sku !== undefined ? { sku: input.sku } : {}),
        ...(input.barcode !== undefined
          ? { barcode: input.barcode ?? null }
          : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description ?? null }
          : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.price !== undefined ? { price: input.price } : {}),
        ...(input.costPrice !== undefined
          ? { costPrice: input.costPrice }
          : {}),
        ...(input.categoryId !== undefined
          ? { categoryId: input.categoryId }
          : {}),
        ...(input.taxId !== undefined ? { taxId: input.taxId } : {}),
        ...(input.trackStock !== undefined
          ? { trackStock: input.trackStock }
          : {}),
        ...(input.isSellable !== undefined
          ? { isSellable: input.isSellable }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.minStock !== undefined ? { minStock: input.minStock } : {}),
      },
    });

    if (!existing.trackStock && updated.trackStock) {
      await createStockBalancesForProduct(tx, {
        merchantId,
        productId: updated.id,
      });
    }

    await recordActivity(tx, {
      merchantId,
      type: "PRODUCT_UPDATED",
      description: `Produk ${updated.name} diperbarui`,
      actorUserId: userId,
      productId: updated.id,
    });
    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "product.updated",
      entityType: "Product",
      entityId: updated.id,
      beforeData: {
        name: existing.name,
        price: existing.price.toString(),
        costPrice: existing.costPrice.toString(),
        isActive: existing.isActive,
      },
      afterData: {
        name: updated.name,
        price: updated.price.toString(),
        costPrice: updated.costPrice.toString(),
        isActive: updated.isActive,
      },
      headers,
    });

    return { id: updated.id };
  });
}

export async function archiveProduct(params: {
  merchantId: string;
  productId: string;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const existing = await tx.product.findFirst({
      where: {
        id: params.productId,
        merchantId: params.merchantId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Produk tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const updated = await tx.product.update({
      where: { id: existing.id },
      data: { isActive: false, deletedAt: new Date() },
    });

    await recordActivity(tx, {
      merchantId: params.merchantId,
      type: "PRODUCT_UPDATED",
      description: `Produk ${existing.name} diarsipkan`,
      actorUserId: params.userId,
      productId: existing.id,
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "product.archived",
      entityType: "Product",
      entityId: existing.id,
      beforeData: { isActive: existing.isActive },
      afterData: { isActive: updated.isActive, deletedAt: updated.deletedAt },
      headers: params.headers,
    });

    return { id: existing.id };
  });
}

export async function listPaymentMethods(params: { merchantId: string }) {
  const methods = await db.paymentMethod.findMany({
    where: {
      isActive: true,
      OR: [{ merchantId: null }, { merchantId: params.merchantId }],
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return methods.map((method) => ({
    id: method.id,
    code: method.code,
    name: method.name,
    type: method.type,
  }));
}

export async function listTaxes(params: { merchantId: string }) {
  const taxes = await db.tax.findMany({
    where: { merchantId: params.merchantId },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  });

  return taxes.map((tax) => ({
    id: tax.id,
    name: tax.name,
    rate: tax.rate.toString(),
    isInclusive: tax.isInclusive,
    isDefault: tax.isDefault,
    isActive: tax.isActive,
  }));
}

export async function createTax(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: {
    name: string;
    rate: string;
    isInclusive: boolean;
    isDefault: boolean;
  };
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    if (params.input.isDefault) {
      await tx.tax.updateMany({
        where: { merchantId: params.merchantId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const tax = await tx.tax.create({
      data: {
        merchantId: params.merchantId,
        name: params.input.name,
        rate: params.input.rate,
        isInclusive: params.input.isInclusive,
        isDefault: params.input.isDefault,
      },
    });

    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "tax.created",
      entityType: "Tax",
      entityId: tax.id,
      afterData: {
        name: tax.name,
        rate: tax.rate.toString(),
        isInclusive: tax.isInclusive,
      },
      headers: params.headers,
    });

    return { id: tax.id };
  });
}

export async function updateTax(params: {
  merchantId: string;
  taxId: string;
  userId: string;
  headers: Headers;
  input: {
    name?: string;
    rate?: string;
    isInclusive?: boolean;
    isDefault?: boolean;
    isActive?: boolean;
  };
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const existing = await tx.tax.findFirst({
      where: { id: params.taxId, merchantId: params.merchantId },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Pajak tidak ditemukan", {
        httpStatus: 404,
      });
    }

    if (params.input.isDefault) {
      await tx.tax.updateMany({
        where: {
          merchantId: params.merchantId,
          isDefault: true,
          id: { not: existing.id },
        },
        data: { isDefault: false },
      });
    }

    const updated = await tx.tax.update({
      where: { id: existing.id },
      data: {
        ...(params.input.name !== undefined ? { name: params.input.name } : {}),
        ...(params.input.rate !== undefined ? { rate: params.input.rate } : {}),
        ...(params.input.isInclusive !== undefined
          ? { isInclusive: params.input.isInclusive }
          : {}),
        ...(params.input.isDefault !== undefined
          ? { isDefault: params.input.isDefault }
          : {}),
        ...(params.input.isActive !== undefined
          ? { isActive: params.input.isActive }
          : {}),
      },
    });

    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "tax.updated",
      entityType: "Tax",
      entityId: existing.id,
      beforeData: {
        name: existing.name,
        rate: existing.rate.toString(),
        isActive: existing.isActive,
      },
      afterData: {
        name: updated.name,
        rate: updated.rate.toString(),
        isActive: updated.isActive,
      },
      headers: params.headers,
    });

    return { id: updated.id };
  });
}

export async function uploadProductImage(params: {
  merchantId: string;
  productId: string;
  base64: string;
  mimeType: string;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  const product = await db.product.findFirst({
    where: {
      id: params.productId,
      merchantId: params.merchantId,
      deletedAt: null,
    },
    select: { id: true },
  });
  if (!product) {
    throw new AppError("NOT_FOUND", "Produk tidak ditemukan", {
      httpStatus: 404,
    });
  }

  let stored;
  try {
    stored = await saveProductImage({
      merchantId: params.merchantId,
      base64: params.base64,
      mimeType: params.mimeType,
    });
  } catch (error) {
    throw new AppError(
      "BAD_REQUEST",
      error instanceof Error ? error.message : "Gagal menyimpan gambar",
    );
  }

  return withTransaction(async (tx) => {
    await tx.product.update({
      where: { id: product.id },
      data: { imageUrl: stored.url },
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "product.image_updated",
      entityType: "Product",
      entityId: product.id,
      afterData: { imageUrl: stored.url },
      headers: params.headers,
    });
    return { imageUrl: stored.url };
  });
}
