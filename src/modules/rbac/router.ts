import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  createTRPCRouter,
  permissionProcedure,
  protectedProcedure,
  permissionScopeSchema,
} from "~/server/trpc/trpc";

export const rbacRouter = createTRPCRouter({
  myPermissions: protectedProcedure.query(({ ctx }) => {
    return ctx.memberships.map((membership) => ({
      merchantId: membership.merchantId,
      merchantName: membership.merchantName,
      outletId: membership.outletId,
      outletName: membership.outletName,
      roleCode: membership.roleCode,
      roleName: membership.roleName,
      permissions: membership.permissions,
    }));
  }),

  merchantPermissions: protectedProcedure
    .input(permissionScopeSchema)
    .query(({ ctx, input }) => {
      const membership = ctx.memberships.find(
        (item) =>
          item.merchantId === input.merchantId &&
          (input.outletId === undefined ||
            item.outletId === null ||
            item.outletId === input.outletId),
      );

      if (!membership) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Anda bukan anggota aktif merchant/outlet ini",
        });
      }

      return {
        roleCode: membership.roleCode,
        permissions: membership.permissions,
      };
    }),

  canViewReports: permissionProcedure("report.view").query(({ ctx }) => ({
    allowed: true,
    roleCode: ctx.membership.roleCode,
  })),

  canCreateSale: permissionProcedure("sale.create")
    .input(
      permissionScopeSchema.extend({
        note: z.string().max(100).optional(),
      }),
    )
    .mutation(({ ctx }) => ({
      allowed: true,
      roleCode: ctx.membership.roleCode,
      merchantId: ctx.membership.merchantId,
    })),
});
