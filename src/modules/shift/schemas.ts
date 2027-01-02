import { z } from "zod";

import { outletScopeSchema, permissionScopeSchema } from "~/server/trpc/trpc";

const moneySchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim())
  .refine(
    (value) => /^\d+(\.\d{1,2})?$/.test(value),
    "Format nominal tidak valid (maksimal 2 desimal)",
  );

export const openShiftSchema = outletScopeSchema.extend({
  openingCash: moneySchema,
  notes: z.string().trim().max(500).optional(),
});

export const closeShiftSchema = permissionScopeSchema.extend({
  shiftId: z.uuid(),
  actualCash: moneySchema,
  notes: z.string().trim().max(500).optional(),
});

export const listShiftsSchema = permissionScopeSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const getShiftSchema = permissionScopeSchema.extend({
  shiftId: z.uuid(),
});

export const currentShiftSchema = permissionScopeSchema.extend({
  outletId: z.uuid().optional(),
});

export const addCashMovementSchema = permissionScopeSchema.extend({
  shiftId: z.uuid(),
  type: z.enum(["CASH_IN", "CASH_OUT"]),
  amount: moneySchema.refine(
    (value) => Number(value) > 0,
    "Nominal harus lebih dari 0",
  ),
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(255),
  notes: z.string().trim().max(500).optional(),
});

export const listCashMovementsSchema = permissionScopeSchema.extend({
  shiftId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
