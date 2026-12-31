import {
  createTRPCRouter,
  outletProcedure,
  permissionProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import {
  findMembershipForPermission,
  getAccessibleOutletIds,
} from "~/server/auth/authorize";
import {
  createSaleSchema,
  getSaleSchema,
  listSalesSchema,
  previewSaleSchema,
  refundSaleSchema,
  voidSaleSchema,
} from "~/modules/sales/schemas";
import {
  createSale,
  getSale,
  listSales,
  previewSale,
  refundSale,
  voidSale,
} from "~/modules/sales/service";

export const salesRouter = createTRPCRouter({
  create: outletProcedure("sale.create")
    .input(createSaleSchema)
    .mutation(({ ctx, input }) => {
      const discountMembership = findMembershipForPermission(
        ctx.memberships,
        input,
        "sale.discount",
      );
      const maxDiscountPercent = discountMembership?.maxDiscountPercent
        ? Number(discountMembership.maxDiscountPercent)
        : null;
      return createSale({
        merchantId: input.merchantId,
        outlet: ctx.outlet,
        userId: ctx.user.id,
        canDiscount: Boolean(discountMembership),
        maxDiscountPercent,
        headers: ctx.headers,
        input,
      });
    }),

  preview: outletProcedure("sale.create")
    .input(previewSaleSchema)
    .query(({ input }) =>
      previewSale({
        merchantId: input.merchantId,
        outletId: input.outletId,
        input,
      }),
    ),

  list: scopedProcedure.input(listSalesSchema).query(({ ctx, input }) =>
    listSales({
      merchantId: input.merchantId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      input,
    }),
  ),

  get: scopedProcedure.input(getSaleSchema).query(({ ctx, input }) =>
    getSale({
      merchantId: input.merchantId,
      saleId: input.saleId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
    }),
  ),

  void: permissionProcedure("sale.void")
    .input(voidSaleSchema)
    .mutation(({ ctx, input }) =>
      voidSale({
        merchantId: input.merchantId,
        saleId: input.saleId,
        reason: input.reason,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  refund: outletProcedure("sale.refund")
    .input(refundSaleSchema)
    .mutation(({ ctx, input }) =>
      refundSale({
        merchantId: input.merchantId,
        outletId: input.outletId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),
});
