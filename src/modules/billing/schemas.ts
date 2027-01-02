import { z } from "zod";

import { permissionScopeSchema } from "~/server/trpc/trpc";

const invoiceCheckoutSchema = z.object({
  planId: z.uuid(),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]).default("MONTHLY"),
});

export const createInvoiceSchema = permissionScopeSchema.extend(
  invoiceCheckoutSchema.shape,
);

export const uploadProofSchema = permissionScopeSchema.extend({
  base64: z.string().min(1, "File wajib dipilih"),
  mimeType: z.string().min(1),
});

export const submitManualPaymentSchema = permissionScopeSchema.extend({
  invoiceId: z.uuid(),
  referenceNo: z.string().trim().min(3, "Nomor referensi wajib diisi").max(100),
  proofUrl: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createCheckoutSchema = permissionScopeSchema.extend({
  invoiceId: z.uuid(),
});

export const cancelPendingPaymentSchema = permissionScopeSchema.extend({
  paymentId: z.uuid(),
});

export const syncPaymentSchema = permissionScopeSchema.extend({
  invoiceId: z.uuid(),
});

export const listInvoicesSchema = permissionScopeSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminListPaymentsSchema = z.object({
  status: z.enum(["PENDING", "PAID", "FAILED", "REFUNDED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const adminVerifyPaymentSchema = z.object({
  paymentId: z.uuid(),
});

export const adminRejectPaymentSchema = z.object({
  paymentId: z.uuid(),
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(500),
});

export const adminChangePlanSchema = z.object({
  merchantId: z.uuid(),
  planId: z.uuid(),
  status: z
    .enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELED", "EXPIRED"])
    .default("ACTIVE"),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]).default("MONTHLY"),
  periodMonths: z.coerce.number().int().min(1).max(24).optional(),
});

export const adminListMerchantsSchema = z.object({
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
