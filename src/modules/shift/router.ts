import {
  createTRPCRouter,
  outletProcedure,
  permissionProcedure,
  scopedProcedure,
} from "~/server/trpc/trpc";
import {
  findMembershipsForScope,
  getAccessibleOutletIds,
} from "~/server/auth/authorize";
import {
  addCashMovementSchema,
  closeShiftSchema,
  currentShiftSchema,
  getShiftSchema,
  listCashMovementsSchema,
  listShiftsSchema,
  openShiftSchema,
} from "~/modules/shift/schemas";
import {
  addCashMovement,
  closeShift,
  getCurrentShift,
  getShift,
  listCashMovements,
  listShifts,
  openShift,
} from "~/modules/shift/service";

export const shiftRouter = createTRPCRouter({
  open: outletProcedure("shift.open")
    .input(openShiftSchema)
    .mutation(({ ctx, input }) =>
      openShift({
        merchantId: input.merchantId,
        outletId: input.outletId,
        userId: ctx.user.id,
        headers: ctx.headers,
        input: {
          openingCash: input.openingCash,
          notes: input.notes,
        },
      }),
    ),

  current: scopedProcedure.input(currentShiftSchema).query(({ ctx, input }) =>
    getCurrentShift({
      merchantId: input.merchantId,
      userId: ctx.user.id,
      outletId: input.outletId,
    }),
  ),

  cashMovement: permissionProcedure("shift.open")
    .input(addCashMovementSchema)
    .mutation(({ ctx, input }) => {
      const canManageOthers = findMembershipsForScope(
        ctx.memberships,
        input,
      ).some((membership) => membership.permissions.includes("shift.view_all"));
      return addCashMovement({
        merchantId: input.merchantId,
        shiftId: input.shiftId,
        type: input.type,
        amount: input.amount,
        reason: input.reason,
        notes: input.notes,
        userId: ctx.user.id,
        canManageOthers,
        headers: ctx.headers,
      });
    }),

  cashMovements: scopedProcedure
    .input(listCashMovementsSchema)
    .query(({ ctx, input }) => {
      const canViewAll = findMembershipsForScope(ctx.memberships, input).some(
        (membership) => membership.permissions.includes("shift.view_all"),
      );
      return listCashMovements({
        merchantId: input.merchantId,
        allowedOutletIds: getAccessibleOutletIds(
          ctx.memberships,
          input.merchantId,
        ),
        canViewAll,
        userId: ctx.user.id,
        input,
      });
    }),

  close: permissionProcedure("shift.close")
    .input(closeShiftSchema)
    .mutation(({ ctx, input }) => {
      const canCloseOthers = findMembershipsForScope(
        ctx.memberships,
        input,
      ).some((membership) => membership.permissions.includes("shift.view_all"));
      return closeShift({
        merchantId: input.merchantId,
        shiftId: input.shiftId,
        actualCash: input.actualCash,
        notes: input.notes,
        userId: ctx.user.id,
        canCloseOthers,
        headers: ctx.headers,
      });
    }),

  list: scopedProcedure.input(listShiftsSchema).query(({ ctx, input }) => {
    const canViewAll = findMembershipsForScope(ctx.memberships, input).some(
      (membership) => membership.permissions.includes("shift.view_all"),
    );
    return listShifts({
      merchantId: input.merchantId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      canViewAll,
      userId: ctx.user.id,
      input,
    });
  }),

  get: scopedProcedure.input(getShiftSchema).query(({ ctx, input }) => {
    const canViewAll = findMembershipsForScope(ctx.memberships, input).some(
      (membership) => membership.permissions.includes("shift.view_all"),
    );
    return getShift({
      merchantId: input.merchantId,
      shiftId: input.shiftId,
      allowedOutletIds: getAccessibleOutletIds(
        ctx.memberships,
        input.merchantId,
      ),
      canViewAll,
      userId: ctx.user.id,
    });
  }),
});
