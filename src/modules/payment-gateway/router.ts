import {
  createTRPCRouter,
  merchantProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import {
  gatewayStatusSchema,
  getGatewayConfigSchema,
  saveGatewayConfigSchema,
  testGatewayConnectionSchema,
} from "~/modules/payment-gateway/schemas";
import {
  getGatewayConfig,
  getGatewayStatus,
  saveGatewayConfig,
  testGatewayConnection,
} from "~/modules/payment-gateway/service";

export const paymentGatewayRouter = createTRPCRouter({
  status: scopedProcedure
    .input(gatewayStatusSchema)
    .query(({ input }) => getGatewayStatus({ merchantId: input.merchantId })),

  getConfig: merchantProcedure("merchant.manage")
    .input(getGatewayConfigSchema)
    .query(({ input }) => getGatewayConfig({ merchantId: input.merchantId })),

  saveConfig: merchantProcedure("merchant.manage")
    .input(saveGatewayConfigSchema)
    .mutation(({ ctx, input }) =>
      saveGatewayConfig({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: {
          serverKey: input.serverKey,
          isProduction: input.isProduction,
          isActive: input.isActive,
        },
      }),
    ),

  testConnection: merchantProcedure("merchant.manage")
    .input(testGatewayConnectionSchema)
    .mutation(({ input }) =>
      testGatewayConnection({
        merchantId: input.merchantId,
        input: {
          serverKey: input.serverKey,
          isProduction: input.isProduction,
        },
      }),
    ),
});
