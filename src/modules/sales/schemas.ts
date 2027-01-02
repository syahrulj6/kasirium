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

const qtySchema = decimalString(3, "qty").refine(
  (value) => Number(value) > 0,
  "Qty harus lebih dari 0",
);

const moneySchema = decimalString(2, "nominal");

const discountSchema = z.object({
  type: z.enum(["PERCENT", "AMOUNT"]),
  value: moneySchema,
  reason: z.string().trim().max(255).optional(),
});

const saleItemSchema = z.object({
  productId: z.uuid(),
  qty: qtySchema,
  notes: z.string().trim().max(255).optional(),
  discount: discountSchema.optional(),
});

const tenderSchema = z.object({
  paymentMethodId: z.uuid(),
  amount: moneySchema.refine(
    (value) => Number(value) > 0,
    "Nominal pembayaran harus lebih dari 0",
  ),
  tenderedAmount: moneySchema.optional(),
  referenceNo: z.string().trim().max(100).optional(),
});

export const createSaleSchema = outletScopeSchema.extend({
  customerId: z.uuid().optional(),
  items: z.array(saleItemSchema).min(1, "Keranjang tidak boleh kosong"),
  discount: discountSchema.optional(),
  taxId: z.uuid().optional(),
  tenders: z.array(tenderSchema).min(1, "Pilih metode pembayaran"),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
});

export const previewSaleSchema = outletScopeSchema.extend({
  items: z.array(saleItemSchema).min(1, "Keranjang tidak boleh kosong"),
  discount: discountSchema.optional(),
  taxId: z.uuid().optional(),
});

export const midtransQrisSaleSchema = previewSaleSchema.extend({
  customerId: z.uuid().optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
});

export const cancelMidtransSaleSchema = outletScopeSchema.extend({
  saleId: z.uuid(),
});

export const paymentStatusSchema = permissionScopeSchema.extend({
  saleId: z.uuid(),
});

export const listSalesSchema = permissionScopeSchema.extend({
  status: z
    .enum([
      "UNPAID",
      "PARTIAL",
      "PAID",
      "PENDING_PAYMENT",
      "VOID",
      "REFUNDED",
      "PARTIALLY_REFUNDED",
    ])
    .optional(),
  customerId: z.uuid().optional(),
  search: z.string().trim().max(100).optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const getSaleSchema = permissionScopeSchema.extend({
  saleId: z.uuid(),
});

export const getReceiptSchema = z.object({
  saleId: z.uuid(),
});

export const voidSaleSchema = permissionScopeSchema.extend({
  saleId: z.uuid(),
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(255),
});

const refundItemSchema = z.object({
  saleItemId: z.uuid(),
  qty: qtySchema,
});

export const refundSaleSchema = outletScopeSchema.extend({
  saleId: z.uuid(),
  items: z.array(refundItemSchema).min(1, "Pilih item yang direfund"),
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter").max(255),
  restock: z.boolean().default(true),
  paymentMethodId: z.uuid(),
  referenceNo: z.string().trim().max(100).optional(),
  idempotencyKey: z.string().trim().min(8).max(100).optional(),
});

export type CreateSaleInput = z.infer<typeof createSaleSchema>;
export type PreviewSaleInput = z.infer<typeof previewSaleSchema>;
export type MidtransQrisSaleInput = z.infer<typeof midtransQrisSaleSchema>;
export type ListSalesInput = z.infer<typeof listSalesSchema>;
export type RefundSaleInput = z.infer<typeof refundSaleSchema>;
