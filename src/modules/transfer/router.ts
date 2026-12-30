import {
  createTRPCRouter,
  permissionProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import {
  createTransfer,
  getTransfer,
  listTransfers,
  receiveTransfer,
  sendTransfer,
  cancelTransfer,
} from "~/modules/transfer/service";
import {
  createTransferSchema,
  getTransferSchema,
  listTransfersSchema,
  receiveTransferSchema,
  transferActionSchema,
} from "~/modules/transfer/schemas";

export const transferRouter = createTRPCRouter({
  list: scopedProcedure.input(listTransfersSchema).query(({ ctx, input }) =>
    listTransfers({
      merchantId: input.merchantId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      input,
    }),
  ),

  get: scopedProcedure.input(getTransferSchema).query(({ ctx, input }) =>
    getTransfer({
      merchantId: input.merchantId,
      transferId: input.transferId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
    }),
  ),

  create: permissionProcedure("inventory.adjust")
    .input(createTransferSchema)
    .mutation(({ ctx, input }) =>
      createTransfer({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        headers: ctx.headers,
        input,
      }),
    ),

  send: permissionProcedure("inventory.adjust")
    .input(transferActionSchema)
    .mutation(({ ctx, input }) =>
      sendTransfer({
        merchantId: input.merchantId,
        transferId: input.transferId,
        userId: ctx.user.id,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        headers: ctx.headers,
      }),
    ),

  receive: permissionProcedure("inventory.adjust")
    .input(receiveTransferSchema)
    .mutation(({ ctx, input }) =>
      receiveTransfer({
        merchantId: input.merchantId,
        transferId: input.transferId,
        userId: ctx.user.id,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        headers: ctx.headers,
        input: { items: input.items },
      }),
    ),

  cancel: permissionProcedure("inventory.adjust")
    .input(transferActionSchema)
    .mutation(({ ctx, input }) =>
      cancelTransfer({
        merchantId: input.merchantId,
        transferId: input.transferId,
        userId: ctx.user.id,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        headers: ctx.headers,
      }),
    ),
});
