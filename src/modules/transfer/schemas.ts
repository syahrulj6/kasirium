import { z } from "zod";

import { permissionScopeSchema } from "~/server/trpc/trpc";

const qtySchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim())
  .refine((value) => /^\d+(\.\d{1,3})?$/.test(value), "Format qty tidak valid");

const positiveQtySchema = qtySchema.refine(
  (value) => Number(value) > 0,
  "Qty harus lebih dari 0",
);

export const createTransferSchema = permissionScopeSchema.extend({
  fromOutletId: z.uuid(),
  toOutletId: z.uuid(),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        productId: z.uuid(),
        qty: positiveQtySchema,
      }),
    )
    .min(1, "Minimal satu item"),
});

export const listTransfersSchema = permissionScopeSchema.extend({
  status: z
    .enum(["DRAFT", "IN_TRANSIT", "RECEIVED", "PARTIAL", "CANCELED"])
    .optional(),
  fromOutletId: z.uuid().optional(),
  toOutletId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const getTransferSchema = permissionScopeSchema.extend({
  transferId: z.uuid(),
});

export const transferActionSchema = permissionScopeSchema.extend({
  transferId: z.uuid(),
});

export const receiveTransferSchema = permissionScopeSchema.extend({
  transferId: z.uuid(),
  items: z
    .array(
      z.object({
        transferItemId: z.uuid(),
        qtyReceived: qtySchema,
      }),
    )
    .optional(),
});

export type CreateTransferInput = z.infer<typeof createTransferSchema>;
