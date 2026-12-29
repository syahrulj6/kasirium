import {
  createTRPCRouter,
  merchantProcedure,
  permissionScopeSchema,
  protectedProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import {
  archiveOutletSchema,
  createOutletSchema,
  onboardingSchema,
  updateMerchantSchema,
  updateOutletSchema,
} from "~/modules/merchant/schemas";
import {
  archiveOutlet,
  createOutlet,
  getMerchant,
  listOutlets,
  onboardMerchant,
  updateMerchant,
  updateOutlet,
} from "~/modules/merchant/service";

export const merchantRouter = createTRPCRouter({
  onboarding: protectedProcedure
    .input(onboardingSchema)
    .mutation(({ ctx, input }) =>
      onboardMerchant({
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  get: scopedProcedure
    .input(permissionScopeSchema)
    .query(({ input }) => getMerchant({ merchantId: input.merchantId })),

  update: merchantProcedure("merchant.manage")
    .input(updateMerchantSchema)
    .mutation(({ ctx, input }) =>
      updateMerchant({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  outlets: scopedProcedure
    .input(permissionScopeSchema)
    .query(({ ctx, input }) =>
      listOutlets({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
      }),
    ),

  createOutlet: merchantProcedure("outlet.manage")
    .input(createOutletSchema)
    .mutation(({ ctx, input }) =>
      createOutlet({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  updateOutlet: merchantProcedure("outlet.manage")
    .input(updateOutletSchema)
    .mutation(({ ctx, input }) =>
      updateOutlet({
        merchantId: input.merchantId,
        outletId: input.outletId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  archiveOutlet: merchantProcedure("outlet.manage")
    .input(archiveOutletSchema)
    .mutation(({ ctx, input }) =>
      archiveOutlet({
        merchantId: input.merchantId,
        outletId: input.outletId,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),
});
