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
