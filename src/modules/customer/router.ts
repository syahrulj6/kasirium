import {
  createTRPCRouter,
  merchantProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import {
  archiveCustomerSchema,
  createCustomerSchema,
  listCustomersSchema,
  updateCustomerSchema,
} from "~/modules/customer/schemas";
import {
  archiveCustomer,
  createCustomer,
  listCustomers,
  updateCustomer,
} from "~/modules/customer/service";

export const customerRouter = createTRPCRouter({
  list: scopedProcedure.input(listCustomersSchema).query(({ input }) =>
    listCustomers({
      merchantId: input.merchantId,
      input,
    }),
  ),

  create: merchantProcedure("customer.manage")
    .input(createCustomerSchema)
    .mutation(({ ctx, input }) =>
      createCustomer({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  update: merchantProcedure("customer.manage")
    .input(updateCustomerSchema)
    .mutation(({ ctx, input }) =>
      updateCustomer({
        merchantId: input.merchantId,
        customerId: input.customerId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  archive: merchantProcedure("customer.manage")
    .input(archiveCustomerSchema)
    .mutation(({ ctx, input }) =>
      archiveCustomer({
        merchantId: input.merchantId,
        customerId: input.customerId,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),
});
