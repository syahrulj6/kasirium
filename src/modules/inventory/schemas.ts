import { z } from "zod";

import { outletScopeSchema, permissionScopeSchema } from "~/server/trpc/trpc";

export const listStockSchema = permissionScopeSchema.extend({
  search: z.string().trim().max(100).optional(),
  lowStockOnly: z.boolean().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const listMovementsSchema = permissionScopeSchema.extend({
  productId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const adjustStockSchema = outletScopeSchema.extend({
  productId: z.uuid(),
  type: z.enum(["ADJUSTMENT_IN", "ADJUSTMENT_OUT"]),
  qty: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,3})?$/, "Format qty tidak valid")
    .refine((value) => Number(value) > 0, "Qty harus lebih dari 0"),
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(255),
  notes: z.string().trim().max(500).optional(),
});

export type ListStockInput = z.infer<typeof listStockSchema>;
export type ListMovementsInput = z.infer<typeof listMovementsSchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
