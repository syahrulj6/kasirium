import { createTRPCRouter, permissionProcedure } from "~/server/trpc/trpc";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import { reportRangeSchema } from "~/modules/reporting/schemas";
import {
  getSalesByCashier,
  getSalesByPaymentMethod,
  getSalesByProduct,
  getSalesSummary,
} from "~/modules/reporting/service";

export const reportingRouter = createTRPCRouter({
  summary: permissionProcedure("report.view")
    .input(reportRangeSchema)
    .query(({ ctx, input }) =>
      getSalesSummary({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      }),
    ),

  byPaymentMethod: permissionProcedure("report.view")
    .input(reportRangeSchema)
    .query(({ ctx, input }) =>
      getSalesByPaymentMethod({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      }),
    ),

  byProduct: permissionProcedure("report.view")
    .input(reportRangeSchema)
    .query(({ ctx, input }) =>
      getSalesByProduct({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      }),
    ),

  byCashier: permissionProcedure("report.view")
    .input(reportRangeSchema)
    .query(({ ctx, input }) =>
      getSalesByCashier({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      }),
    ),
});
