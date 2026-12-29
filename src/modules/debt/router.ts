import {
  createTRPCRouter,
  outletProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import { listDebtsSchema, payDebtSchema } from "~/modules/debt/schemas";
import { listDebts, payDebt } from "~/modules/debt/service";

export const debtRouter = createTRPCRouter({
  list: scopedProcedure.input(listDebtsSchema).query(({ ctx, input }) =>
    listDebts({
      merchantId: input.merchantId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      input,
    }),
  ),

  pay: outletProcedure("debt.manage")
    .input(payDebtSchema)
    .mutation(({ ctx, input }) =>
      payDebt({
        merchantId: input.merchantId,
        outletId: input.outletId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),
});
