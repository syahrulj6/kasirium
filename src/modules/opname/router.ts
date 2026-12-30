import {
  createTRPCRouter,
  permissionProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import {
  createOpname,
  getOpname,
  listOpnames,
  updateOpnameItems,
  completeOpname,
  cancelOpname,
} from "~/modules/opname/service";
import {
  createOpnameSchema,
  getOpnameSchema,
  listOpnamesSchema,
  opnameActionSchema,
  updateOpnameItemsSchema,
} from "~/modules/opname/schemas";

export const opnameRouter = createTRPCRouter({
  list: scopedProcedure.input(listOpnamesSchema).query(({ ctx, input }) =>
    listOpnames({
      merchantId: input.merchantId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      input,
    }),
  ),

  get: scopedProcedure.input(getOpnameSchema).query(({ ctx, input }) =>
    getOpname({
      merchantId: input.merchantId,
      opnameId: input.opnameId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
    }),
  ),

  create: permissionProcedure("inventory.adjust")
    .input(createOpnameSchema)
    .mutation(({ ctx, input }) =>
      createOpname({
        merchantId: input.merchantId,
        outletId: input.outletId,
        userId: ctx.user.id,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        headers: ctx.headers,
        input: { categoryId: input.categoryId, notes: input.notes },
      }),
    ),

  updateItems: permissionProcedure("inventory.adjust")
    .input(updateOpnameItemsSchema)
    .mutation(({ ctx, input }) =>
      updateOpnameItems({
        merchantId: input.merchantId,
        opnameId: input.opnameId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        userId: ctx.user.id,
        headers: ctx.headers,
        input: { items: input.items },
      }),
    ),

  complete: permissionProcedure("inventory.adjust")
    .input(opnameActionSchema)
    .mutation(({ ctx, input }) =>
      completeOpname({
        merchantId: input.merchantId,
        opnameId: input.opnameId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  cancel: permissionProcedure("inventory.adjust")
    .input(opnameActionSchema)
    .mutation(({ ctx, input }) =>
      cancelOpname({
        merchantId: input.merchantId,
        opnameId: input.opnameId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),
});
