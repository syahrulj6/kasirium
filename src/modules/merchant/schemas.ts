import { z } from "zod";

import { permissionScopeSchema } from "~/server/trpc/trpc";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

const outletCodeSchema = z
  .string()
  .trim()
  .min(1, "Kode outlet wajib diisi")
  .max(20)
  .regex(/^[A-Za-z0-9_-]+$/, "Kode outlet hanya boleh huruf, angka, - dan _");

export const onboardingSchema = z.object({
  name: z.string().trim().min(2, "Nama usaha minimal 2 karakter").max(150),
  address: optionalText(500),
  phone: optionalText(30),
  timezone: z.string().trim().min(1).max(64).default("Asia/Jakarta"),
  requireShift: z.boolean().default(true),
  outletName: z.string().trim().min(1, "Nama outlet wajib diisi").max(150),
  outletCode: outletCodeSchema.default("MAIN"),
  outletAddress: optionalText(500),
  outletPhone: optionalText(30),
});

export const updateMerchantSchema = permissionScopeSchema.extend({
  name: z.string().trim().min(2).max(150).optional(),
  address: z.string().trim().max(500).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  taxInclusiveDefault: z.boolean().optional(),
  requireShift: z.boolean().optional(),
  receiptFooter: z.string().trim().max(500).nullable().optional(),
});

export const createOutletSchema = permissionScopeSchema.extend({
  code: outletCodeSchema,
  name: z.string().trim().min(1, "Nama outlet wajib diisi").max(150),
  address: optionalText(500),
  phone: optionalText(30),
  isDefault: z.boolean().optional(),
});

export const updateOutletSchema = permissionScopeSchema.extend({
  outletId: z.uuid(),
  name: z.string().trim().min(1).max(150).optional(),
  address: z.string().trim().max(500).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  isActive: z.boolean().optional(),
  isDefault: z.boolean().optional(),
});

export const archiveOutletSchema = permissionScopeSchema.extend({
  outletId: z.uuid(),
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type UpdateMerchantInput = z.infer<typeof updateMerchantSchema>;
