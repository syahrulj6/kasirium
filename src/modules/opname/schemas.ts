import { z } from "zod";

import { outletScopeSchema, permissionScopeSchema } from "~/server/trpc/trpc";

const qtySchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim())
  .refine((value) => /^\d+(\.\d{1,3})?$/.test(value), "Format qty tidak valid");

export const createOpnameSchema = outletScopeSchema.extend({
  categoryId: z.uuid().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const listOpnamesSchema = permissionScopeSchema.extend({
  status: z.enum(["DRAFT", "COMPLETED", "CANCELED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const getOpnameSchema = permissionScopeSchema.extend({
  opnameId: z.uuid(),
});

export const updateOpnameItemsSchema = permissionScopeSchema.extend({
  opnameId: z.uuid(),
  items: z
    .array(
      z.object({
        itemId: z.uuid(),
        countedQty: qtySchema,
      }),
    )
    .min(1),
});

export const opnameActionSchema = permissionScopeSchema.extend({
  opnameId: z.uuid(),
});
