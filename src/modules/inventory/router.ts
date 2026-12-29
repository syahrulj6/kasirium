import { getAccessibleOutletIds } from "~/server/auth/authorize";
import {
  createTRPCRouter,
  outletProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import {
  adjustStockSchema,
  listMovementsSchema,
  listStockSchema,
} from "~/modules/inventory/schemas";
import {
  adjustStock,
  listStockBalances,
  listStockMovements,
} from "~/modules/inventory/service";

export const inventoryRouter = createTRPCRouter({
  list: scopedProcedure.input(listStockSchema).query(({ ctx, input }) =>
    listStockBalances({
      merchantId: input.merchantId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      input,
    }),
  ),

  movements: scopedProcedure
    .input(listMovementsSchema)
    .query(({ ctx, input }) =>
      listStockMovements({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      }),
    ),

  adjust: outletProcedure("inventory.adjust")
    .input(adjustStockSchema)
    .mutation(({ ctx, input }) =>
      adjustStock({
        merchantId: input.merchantId,
        outletId: input.outletId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),
});
