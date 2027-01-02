import {
  createTRPCRouter,
  merchantProcedure,
  permissionScopeSchema,
  platformAdminProcedure,
  protectedProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import { assertWritable } from "~/modules/billing/entitlement";
import {
  adminChangePlanSchema,
  adminListMerchantsSchema,
  adminListPaymentsSchema,
  adminRejectPaymentSchema,
  adminVerifyPaymentSchema,
  cancelPendingPaymentSchema,
  createCheckoutSchema,
  createInvoiceSchema,
  listInvoicesSchema,
  submitManualPaymentSchema,
  syncPaymentSchema,
  uploadProofSchema,
} from "~/modules/billing/schemas";
import {
  adminChangePlan,
  cancelPendingPayment,
  createInvoice,
  createMidtransCheckout,
  getSubscriptionOverview,
  listInvoices,
  listMerchantsForAdmin,
  listPaymentsForAdmin,
  listPlans,
  rejectPayment,
  submitManualPayment,
  syncMidtransPayment,
  uploadBillingProof,
  verifyPayment,
} from "~/modules/billing/service";

export const billingRouter = createTRPCRouter({
  getPlans: protectedProcedure.query(() => listPlans()),

  getSubscription: scopedProcedure
    .input(permissionScopeSchema)
    .query(({ input }) =>
      getSubscriptionOverview({ merchantId: input.merchantId }),
    ),

  createInvoice: merchantProcedure("billing.manage")
    .input(createInvoiceSchema)
    .mutation(async ({ ctx, input }) => {
      await assertWritable(input.merchantId);
      return createInvoice({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: {
          planId: input.planId,
          billingCycle: input.billingCycle,
        },
      });
    }),

  listInvoices: merchantProcedure("billing.view")
    .input(listInvoicesSchema)
    .query(({ input }) =>
      listInvoices({
        merchantId: input.merchantId,
        input: { page: input.page, pageSize: input.pageSize },
      }),
    ),

  createCheckout: merchantProcedure("billing.manage")
    .input(createCheckoutSchema)
    .mutation(({ ctx, input }) =>
      createMidtransCheckout({
        merchantId: input.merchantId,
        invoiceId: input.invoiceId,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  cancelPendingPayment: merchantProcedure("billing.manage")
    .input(cancelPendingPaymentSchema)
    .mutation(({ ctx, input }) =>
      cancelPendingPayment({
        merchantId: input.merchantId,
        paymentId: input.paymentId,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  syncPayment: merchantProcedure("billing.manage")
    .input(syncPaymentSchema)
    .mutation(({ ctx, input }) =>
      syncMidtransPayment({
        merchantId: input.merchantId,
        invoiceId: input.invoiceId,
        userId: ctx.user.id,
      }),
    ),

  uploadProof: merchantProcedure("billing.manage")
    .input(uploadProofSchema)
    .mutation(({ input }) =>
      uploadBillingProof({
        merchantId: input.merchantId,
        base64: input.base64,
        mimeType: input.mimeType,
      }),
    ),

  submitManualPayment: merchantProcedure("billing.manage")
    .input(submitManualPaymentSchema)
    .mutation(({ ctx, input }) =>
      submitManualPayment({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: {
          invoiceId: input.invoiceId,
          referenceNo: input.referenceNo,
          proofUrl: input.proofUrl,
          notes: input.notes,
        },
      }),
    ),

  admin: createTRPCRouter({
    listPayments: platformAdminProcedure
      .input(adminListPaymentsSchema)
      .query(({ input }) =>
        listPaymentsForAdmin({
          status: input.status,
          page: input.page,
          pageSize: input.pageSize,
        }),
      ),

    listMerchants: platformAdminProcedure
      .input(adminListMerchantsSchema)
      .query(({ input }) =>
        listMerchantsForAdmin({
          search: input.search,
          page: input.page,
          pageSize: input.pageSize,
        }),
      ),

    verifyPayment: platformAdminProcedure
      .input(adminVerifyPaymentSchema)
      .mutation(({ ctx, input }) =>
        verifyPayment({
          paymentId: input.paymentId,
          adminUserId: ctx.user.id,
          headers: ctx.headers,
        }),
      ),

    rejectPayment: platformAdminProcedure
      .input(adminRejectPaymentSchema)
      .mutation(({ ctx, input }) =>
        rejectPayment({
          paymentId: input.paymentId,
          reason: input.reason,
          adminUserId: ctx.user.id,
          headers: ctx.headers,
        }),
      ),

    changePlan: platformAdminProcedure
      .input(adminChangePlanSchema)
      .mutation(({ ctx, input }) =>
        adminChangePlan({
          merchantId: input.merchantId,
          planId: input.planId,
          status: input.status,
          billingCycle: input.billingCycle,
          periodMonths: input.periodMonths,
          adminUserId: ctx.user.id,
          headers: ctx.headers,
        }),
      ),
  }),
});
