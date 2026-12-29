import { z } from "zod";

import { permissionScopeSchema } from "~/server/trpc/trpc";

const moneySchema = z
  .union([z.number(), z.string()])
  .transform((value) => String(value).trim())
  .refine(
    (value) => /^\d+(\.\d{1,2})?$/.test(value),
    "Format angka tidak valid (maksimal 2 desimal)",
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const listCustomersSchema = permissionScopeSchema.extend({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createCustomerSchema = permissionScopeSchema.extend({
  name: z.string().trim().min(1, "Nama pelanggan wajib diisi").max(150),
  phone: optionalText(30),
  email: z
    .string()
    .trim()
    .max(255)
    .optional()
    .transform((value) => (value ? value : undefined))
    .pipe(z.email("Format email tidak valid").optional()),
  address: optionalText(500),
  notes: optionalText(500),
  creditLimit: moneySchema.default("0"),
});

export const updateCustomerSchema = permissionScopeSchema.extend({
  customerId: z.uuid(),
  name: z.string().trim().min(1).max(150).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  email: z
    .union([z.email("Format email tidak valid"), z.literal(""), z.null()])
    .optional()
    .transform((value) => (value ? value : null)),
  address: z.string().trim().max(500).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  creditLimit: moneySchema.optional(),
  isActive: z.boolean().optional(),
});

export const archiveCustomerSchema = permissionScopeSchema.extend({
  customerId: z.uuid(),
});

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
