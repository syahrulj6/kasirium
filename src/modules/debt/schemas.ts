import { z } from "zod";

import { outletScopeSchema, permissionScopeSchema } from "~/server/trpc/trpc";

const moneySchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim())
  .refine(
    (value) => /^\d+(\.\d{1,2})?$/.test(value),
    "Format nominal tidak valid",
  );

export const listDebtsSchema = permissionScopeSchema.extend({
  status: z.enum(["OPEN", "PARTIAL", "PAID", "VOID"]).optional(),
  customerId: z.uuid().optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const payDebtSchema = outletScopeSchema.extend({
  debtId: z.uuid(),
  amount: moneySchema,
  paymentMethodId: z.uuid(),
  referenceNo: z.string().trim().max(100).optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
});
