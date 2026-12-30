import {
  createTRPCRouter,
  merchantProcedure,
  permissionProcedure,
  permissionScopeSchema,
  scopedProcedure,
} from "~/server/trpc/trpc";
import {
  findMembershipsForScope,
  getAccessibleOutletIds,
  hasPermission,
} from "~/server/auth/authorize";
import {
  archiveProductSchema,
  createCategorySchema,
  createProductSchema,
  createTaxSchema,
  getProductSchema,
  importProductsSchema,
  listCategoriesSchema,
  listPaymentMethodsSchema,
  listProductsSchema,
  listTaxesSchema,
  updateCategorySchema,
  updateProductSchema,
  updateTaxSchema,
  uploadProductImageSchema,
} from "~/modules/catalog/schemas";
import {
  archiveProduct,
  createCategory,
  createProduct,
  createTax,
  exportProductsCsv,
  getProduct,
  importProductsCsv,
  listCategories,
  listPaymentMethods,
  listProducts,
  listTaxes,
  updateCategory,
  updateProduct,
  updateTax,
  uploadProductImage,
} from "~/modules/catalog/service";

export const catalogRouter = createTRPCRouter({
  listPaymentMethods: scopedProcedure
    .input(listPaymentMethodsSchema)
    .query(({ input }) => listPaymentMethods({ merchantId: input.merchantId })),

  listTaxes: scopedProcedure
    .input(listTaxesSchema)
    .query(({ input }) => listTaxes({ merchantId: input.merchantId })),

  createTax: merchantProcedure("catalog.write")
    .input(createTaxSchema)
    .mutation(({ ctx, input }) =>
      createTax({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: {
          name: input.name,
          rate: input.rate,
          isInclusive: input.isInclusive,
          isDefault: input.isDefault,
        },
      }),
    ),

  updateTax: merchantProcedure("catalog.write")
    .input(updateTaxSchema)
    .mutation(({ ctx, input }) =>
      updateTax({
        merchantId: input.merchantId,
        taxId: input.taxId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: {
          name: input.name,
          rate: input.rate,
          isInclusive: input.isInclusive,
          isDefault: input.isDefault,
          isActive: input.isActive,
        },
      }),
    ),

  listCategories: scopedProcedure
    .input(listCategoriesSchema)
    .query(({ ctx, input }) =>
      listCategories({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
      }),
    ),

  createCategory: merchantProcedure("category.write")
    .input(createCategorySchema)
    .mutation(({ ctx, input }) =>
      createCategory({
        merchantId: input.merchantId,
        outletId: input.outletId,
        name: input.name,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  updateCategory: merchantProcedure("category.write")
    .input(updateCategorySchema)
    .mutation(({ ctx, input }) =>
      updateCategory({
        merchantId: input.merchantId,
        categoryId: input.categoryId,
        name: input.name,
        isActive: input.isActive,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  listProducts: scopedProcedure
    .input(listProductsSchema)
    .query(({ ctx, input }) => {
      const canSeeCost = findMembershipsForScope(ctx.memberships, input).some(
        (membership) => hasPermission(membership, "catalog.write"),
      );
      return listProducts({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        canSeeCost,
        input,
      });
    }),

  getProduct: scopedProcedure
    .input(getProductSchema)
    .query(({ ctx, input }) => {
      const canSeeCost = findMembershipsForScope(ctx.memberships, input).some(
        (membership) => hasPermission(membership, "catalog.write"),
      );
      return getProduct({
        merchantId: input.merchantId,
        productId: input.productId,
        canSeeCost,
      });
    }),

  createProduct: merchantProcedure("catalog.write")
    .input(createProductSchema)
    .mutation(({ ctx, input }) =>
      createProduct({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  updateProduct: merchantProcedure("catalog.write")
    .input(updateProductSchema)
    .mutation(({ ctx, input }) =>
      updateProduct({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input,
      }),
    ),

  archiveProduct: merchantProcedure("catalog.write")
    .input(archiveProductSchema)
    .mutation(({ ctx, input }) =>
      archiveProduct({
        merchantId: input.merchantId,
        productId: input.productId,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),

  exportProducts: permissionProcedure("catalog.read")
    .input(permissionScopeSchema)
    .query(({ input }) => exportProductsCsv({ merchantId: input.merchantId })),

  importProducts: merchantProcedure("catalog.write")
    .input(importProductsSchema)
    .mutation(({ ctx, input }) =>
      importProductsCsv({
        merchantId: input.merchantId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: { csvText: input.csvText },
      }),
    ),

  uploadProductImage: merchantProcedure("catalog.write")
    .input(uploadProductImageSchema)
    .mutation(({ ctx, input }) =>
      uploadProductImage({
        merchantId: input.merchantId,
        productId: input.productId,
        base64: input.base64,
        mimeType: input.mimeType,
        userId: ctx.user.id,
        headers: ctx.headers,
      }),
    ),
});
