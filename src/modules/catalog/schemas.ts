import { z } from "zod";

import { permissionScopeSchema } from "~/server/trpc/trpc";

const moneySchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim())
  .refine(
    (value) => /^\d+(\.\d{1,2})?$/.test(value),
    "Format angka tidak valid (maksimal 2 desimal)",
  );

const qtySchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim())
  .refine(
    (value) => /^\d+(\.\d{1,3})?$/.test(value),
    "Format qty tidak valid (maksimal 3 desimal)",
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const listCategoriesSchema = permissionScopeSchema;

export const createCategorySchema = permissionScopeSchema.extend({
  name: z.string().trim().min(1, "Nama kategori wajib diisi").max(100),
});

export const updateCategorySchema = permissionScopeSchema.extend({
  categoryId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
});

export const listProductsSchema = permissionScopeSchema.extend({
  search: z.string().trim().max(100).optional(),
  categoryId: z.uuid().optional(),
  includeInactive: z.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const getProductSchema = permissionScopeSchema.extend({
  productId: z.uuid(),
});

export const createProductSchema = permissionScopeSchema.extend({
  sku: z.string().trim().min(1, "SKU wajib diisi").max(64),
  barcode: optionalText(64),
  name: z.string().trim().min(1, "Nama produk wajib diisi").max(150),
  description: optionalText(1000),
  unit: z.string().trim().min(1).max(20).default("pcs"),
  price: moneySchema,
  costPrice: moneySchema,
  categoryId: z.uuid().nullable().optional(),
  taxId: z.uuid().nullable().optional(),
  trackStock: z.boolean().default(true),
  isSellable: z.boolean().default(true),
  isActive: z.boolean().default(true),
  minStock: qtySchema.default("0"),
  initialStock: qtySchema.optional(),
  initialOutletId: z.uuid().optional(),
});

export const updateProductSchema = permissionScopeSchema.extend({
  productId: z.uuid(),
  sku: z.string().trim().min(1).max(64).optional(),
  barcode: optionalText(64),
  name: z.string().trim().min(1).max(150).optional(),
  description: optionalText(1000),
  unit: z.string().trim().min(1).max(20).optional(),
  price: moneySchema.optional(),
  costPrice: moneySchema.optional(),
  categoryId: z.uuid().nullable().optional(),
  taxId: z.uuid().nullable().optional(),
  trackStock: z.boolean().optional(),
  isSellable: z.boolean().optional(),
  isActive: z.boolean().optional(),
  minStock: qtySchema.optional(),
});

export const archiveProductSchema = permissionScopeSchema.extend({
  productId: z.uuid(),
});

export const uploadProductImageSchema = permissionScopeSchema.extend({
  productId: z.uuid(),
  base64: z.string().min(1, "Gambar wajib dipilih"),
  mimeType: z.string().min(1),
});

const rateSchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim())
  .refine(
    (value) => /^\d+(\.\d{1,4})?$/.test(value),
    "Format tarif tidak valid",
  );

export const listTaxesSchema = permissionScopeSchema;
export const listPaymentMethodsSchema = permissionScopeSchema;

export const importProductsSchema = permissionScopeSchema.extend({
  csvText: z.string().min(1, "File CSV kosong").max(1_000_000),
});

export const createTaxSchema = permissionScopeSchema.extend({
  name: z.string().trim().min(1, "Nama pajak wajib diisi").max(100),
  rate: rateSchema,
  isInclusive: z.boolean().default(false),
  isDefault: z.boolean().default(false),
});

export const updateTaxSchema = permissionScopeSchema.extend({
  taxId: z.uuid(),
  name: z.string().trim().min(1).max(100).optional(),
  rate: rateSchema.optional(),
  isInclusive: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

export type ListProductsInput = z.infer<typeof listProductsSchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
