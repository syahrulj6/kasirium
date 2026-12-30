import { z } from "zod";

import { createTRPCRouter, permissionProcedure } from "~/server/trpc/trpc";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import { assertFeature } from "~/modules/billing/entitlement";
import { reportRangeSchema } from "~/modules/reporting/schemas";
import {
  exportReportCsv,
  getDebtAging,
  getProfitSummary,
  getSalesByCashier,
  getSalesByPaymentMethod,
  getSalesByProduct,
  getSalesSummary,
  getStockValuation,
} from "~/modules/reporting/service";

const exportSchema = reportRangeSchema.extend({
  type: z.enum([
    "sales",
    "products",
    "payments",
    "inventory",
    "profit",
    "stock_valuation",
    "debt_aging",
  ]),
});

const p1ReportSchema = reportRangeSchema.extend({
  asOf: z.string().optional(),
});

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
    .query(async ({ ctx, input }) => {
      await assertFeature(
        input.merchantId,
        "report_advanced",
        "Laporan per metode bayar memerlukan plan yang lebih tinggi",
      );
      return getSalesByPaymentMethod({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      });
    }),

  byProduct: permissionProcedure("report.view")
    .input(reportRangeSchema)
    .query(async ({ ctx, input }) => {
      await assertFeature(
        input.merchantId,
        "report_advanced",
        "Laporan per produk memerlukan plan yang lebih tinggi",
      );
      return getSalesByProduct({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      });
    }),

  byCashier: permissionProcedure("report.view")
    .input(reportRangeSchema)
    .query(async ({ ctx, input }) => {
      await assertFeature(
        input.merchantId,
        "report_advanced",
        "Laporan per kasir memerlukan plan yang lebih tinggi",
      );
      return getSalesByCashier({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      });
    }),

  profit: permissionProcedure("report.view")
    .input(reportRangeSchema)
    .query(async ({ ctx, input }) => {
      await assertFeature(
        input.merchantId,
        "report_advanced",
        "Laporan laba kotor memerlukan plan yang lebih tinggi",
      );
      return getProfitSummary({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      });
    }),

  stockValuation: permissionProcedure("report.view")
    .input(reportRangeSchema)
    .query(async ({ ctx, input }) => {
      await assertFeature(
        input.merchantId,
        "report_advanced",
        "Laporan valuasi stok memerlukan plan yang lebih tinggi",
      );
      return getStockValuation({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input: { outletId: input.outletId },
      });
    }),

  debtAging: permissionProcedure("report.view")
    .input(p1ReportSchema)
    .query(async ({ ctx, input }) => {
      await assertFeature(
        input.merchantId,
        "report_advanced",
        "Laporan aging piutang memerlukan plan yang lebih tinggi",
      );
      return getDebtAging({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input: { outletId: input.outletId, asOf: input.asOf },
      });
    }),

  exportCsv: permissionProcedure("report.view")
    .input(exportSchema)
    .query(async ({ ctx, input }) => {
      await assertFeature(
        input.merchantId,
        "report_export",
        "Export laporan memerlukan plan yang lebih tinggi",
      );
      return exportReportCsv({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        input,
      });
    }),
});
