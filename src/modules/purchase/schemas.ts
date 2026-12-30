import { z } from "zod";

import { outletScopeSchema, permissionScopeSchema } from "~/server/trpc/trpc";

const decimalString = (maxDecimals: number, label: string) =>
  z
    .union([z.number(), z.string()])
    .transform((value) => String(value).trim())
    .refine(
      (value) => new RegExp(`^\\d+(\\.\\d{1,${maxDecimals}})?$`).test(value),
      `Format ${label} tidak valid`,
    );

const moneySchema = decimalString(2, "nominal");
const qtySchema = decimalString(3, "qty").refine(
  (value) => Number(value) > 0,
  "Qty harus lebih dari 0",
);

export const listSuppliersSchema = permissionScopeSchema.extend({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createSupplierSchema = permissionScopeSchema.extend({
  name: z.string().trim().min(1, "Nama supplier wajib diisi").max(150),
  phone: z.string().trim().max(30).optional(),
  email: z
    .string()
    .trim()
    .max(255)
    .optional()
    .transform((value) => (value ? value : undefined))
    .pipe(z.email("Format email tidak valid").optional()),
  address: z.string().trim().max(500).optional(),
});

export const updateSupplierSchema = permissionScopeSchema.extend({
  supplierId: z.uuid(),
  name: z.string().trim().min(1).max(150).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  email: z
    .union([z.email("Format email tidak valid"), z.literal(""), z.null()])
    .optional()
    .transform((value) => (value ? value : null)),
  address: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().optional(),
});

export const listPurchasesSchema = permissionScopeSchema.extend({
  status: z
    .enum(["DRAFT", "ORDERED", "RECEIVED", "PARTIAL", "CANCELED"])
    .optional(),
  supplierId: z.uuid().optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createPurchaseSchema = outletScopeSchema.extend({
  supplierId: z.uuid().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        productId: z.uuid(),
        qtyOrdered: qtySchema,
        unitCost: moneySchema,
      }),
    )
    .min(1, "Minimal satu item"),
});

export const receivePurchaseSchema = permissionScopeSchema.extend({
  purchaseId: z.uuid(),
  items: z
    .array(
      z.object({
        purchaseItemId: z.uuid(),
        qtyReceived: qtySchema,
      }),
    )
    .min(1, "Minimal satu item diterima"),
});

export const purchaseActionSchema = permissionScopeSchema.extend({
  purchaseId: z.uuid(),
});

export const returnPurchaseSchema = permissionScopeSchema.extend({
  purchaseId: z.uuid(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        purchaseItemId: z.uuid(),
        qty: qtySchema,
        reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(255),
      }),
    )
    .min(1, "Minimal satu item diretur"),
});

export const getPurchaseSchema = permissionScopeSchema.extend({
  purchaseId: z.uuid(),
});

export type CreateSupplierInputSchema = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInputSchema = z.infer<typeof updateSupplierSchema>;
export type CreatePurchaseInputSchema = z.infer<typeof createPurchaseSchema>;
