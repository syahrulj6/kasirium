import {
  createTRPCRouter,
  merchantProcedure,
  outletProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import { getAccessibleOutletIds } from "~/server/auth/authorize";
import {
  cancelPurchase,
  createPurchase,
  createSupplier,
  getPurchase,
  listPurchases,
  listSuppliers,
  receivePurchase,
  returnPurchase,
  updateSupplier,
} from "~/modules/purchase/service";
import {
  createPurchaseSchema,
  createSupplierSchema,
  getPurchaseSchema,
  listPurchasesSchema,
  listSuppliersSchema,
  purchaseActionSchema,
  receivePurchaseSchema,
  returnPurchaseSchema,
  updateSupplierSchema,
} from "~/modules/purchase/schemas";

export const purchaseRouter = createTRPCRouter({
  listSuppliers: scopedProcedure.input(listSuppliersSchema).query(({ input }) =>
    listSuppliers({
      merchantId: input.merchantId,
      input,
    }),
  ),

  createSupplier: merchantProcedure("inventory.purchase")
    .input(createSupplierSchema)
    .mutation(({ ctx, input }) =>
      createSupplier({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  updateSupplier: merchantProcedure("inventory.purchase")
    .input(updateSupplierSchema)
    .mutation(({ ctx, input }) =>
      updateSupplier({
        merchantId: input.merchantId,
        supplierId: input.supplierId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  list: scopedProcedure.input(listPurchasesSchema).query(({ ctx, input }) =>
    listPurchases({
      merchantId: input.merchantId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      input,
    }),
  ),

  get: scopedProcedure.input(getPurchaseSchema).query(({ ctx, input }) =>
    getPurchase({
      merchantId: input.merchantId,
      purchaseId: input.purchaseId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
    }),
  ),

  create: outletProcedure("inventory.purchase")
    .input(createPurchaseSchema)
    .mutation(({ ctx, input }) =>
      createPurchase({
        merchantId: input.merchantId,
        outlet: { id: ctx.outlet.id, code: ctx.outlet.code },
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  receive: merchantProcedure("inventory.purchase")
    .input(receivePurchaseSchema)
    .mutation(({ ctx, input }) =>
      receivePurchase({
        merchantId: input.merchantId,
        purchaseId: input.purchaseId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  cancel: merchantProcedure("inventory.purchase")
    .input(purchaseActionSchema)
    .mutation(({ ctx, input }) =>
      cancelPurchase({
        merchantId: input.merchantId,
        purchaseId: input.purchaseId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  return: merchantProcedure("inventory.purchase")
    .input(returnPurchaseSchema)
    .mutation(({ ctx, input }) =>
      returnPurchase({
        merchantId: input.merchantId,
        purchaseId: input.purchaseId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        userId: ctx.user.id,
        headers: ctx.headers,
        input: { notes: input.notes, items: input.items },
      }),
    ),
});
