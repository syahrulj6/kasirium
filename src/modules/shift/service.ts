import { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";
import {
  withTransaction,
  type TransactionClient,
} from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { assertWritable } from "~/modules/billing/entitlement";

const D = Prisma.Decimal;

function mapShift(shift: {
  id: string;
  merchantId: string;
  outletId: string;
  cashierUserId: string;
  status: "OPEN" | "CLOSED";
  openedAt: Date;
  closedAt: Date | null;
  openingCash: Prisma.Decimal;
  expectedCash: Prisma.Decimal | null;
  actualCash: Prisma.Decimal | null;
  cashDifference: Prisma.Decimal | null;
  notes: string | null;
  cashier?: { id: string; name: string } | null;
  outlet?: { id: string; name: string; code: string } | null;
}) {
  return {
    id: shift.id,
    merchantId: shift.merchantId,
    outletId: shift.outletId,
    outletName: shift.outlet?.name ?? null,
    outletCode: shift.outlet?.code ?? null,
    cashierUserId: shift.cashierUserId,
    cashierName: shift.cashier?.name ?? null,
    status: shift.status,
    openedAt: shift.openedAt,
    closedAt: shift.closedAt,
    openingCash: shift.openingCash.toString(),
    expectedCash: shift.expectedCash?.toString() ?? null,
    actualCash: shift.actualCash?.toString() ?? null,
    cashDifference: shift.cashDifference?.toString() ?? null,
    notes: shift.notes,
  };
}

async function computeExpectedCash(
  client: TransactionClient,
  shiftId: string,
): Promise<Prisma.Decimal> {
  const result = await client.cashMovement.aggregate({
    where: { shiftId },
    _sum: { amount: true },
  });
  return result._sum.amount ?? new D(0);
}

export async function openShift(params: {
  merchantId: string;
  outletId: string;
  userId: string;
  headers: Headers;
  input: { openingCash: string; notes?: string };
}) {
  const { merchantId, outletId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const existing = await tx.shift.findFirst({
      where: { outletId, cashierUserId: userId, status: "OPEN" },
      select: { id: true, openedAt: true },
    });
    if (existing) {
      throw new AppError(
        "CONFLICT",
        "Anda masih memiliki shift terbuka di outlet ini",
        { httpStatus: 409 },
      );
    }

    const shift = await tx.shift.create({
      data: {
        merchantId,
        outletId,
        cashierUserId: userId,
        status: "OPEN",
        openingCash: input.openingCash,
        notes: input.notes ?? null,
      },
    });

    await tx.cashMovement.create({
      data: {
        merchantId,
        outletId,
        shiftId: shift.id,
        type: "OPENING",
        amount: input.openingCash,
        referenceType: "SHIFT",
        referenceId: shift.id,
        notes: "Modal awal shift",
        createdByUserId: userId,
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId,
      type: "SHIFT_OPENED",
      description: `Shift dibuka dengan modal ${input.openingCash}`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId,
      actorUserId: userId,
      action: "shift.opened",
      entityType: "Shift",
      entityId: shift.id,
      afterData: { openingCash: input.openingCash },
      headers,
    });

    return { id: shift.id, openedAt: shift.openedAt };
  });
}

export async function getCurrentShift(params: {
  merchantId: string;
  userId: string;
  outletId?: string;
}) {
  const shift = await db.shift.findFirst({
    where: {
      merchantId: params.merchantId,
      cashierUserId: params.userId,
      status: "OPEN",
      ...(params.outletId ? { outletId: params.outletId } : {}),
    },
    include: {
      outlet: { select: { id: true, name: true, code: true } },
      cashier: { select: { id: true, name: true } },
    },
    orderBy: { openedAt: "desc" },
  });

  if (!shift) return null;

  const expectedCash = await computeExpectedCash(db, shift.id);
  return {
    ...mapShift(shift),
    expectedCash: expectedCash.toString(),
  };
}

export async function closeShift(params: {
  merchantId: string;
  shiftId: string;
  actualCash: string;
  notes?: string;
  userId: string;
  canCloseOthers: boolean;
  headers: Headers;
}) {
  const {
    merchantId,
    shiftId,
    actualCash,
    notes,
    userId,
    canCloseOthers,
    headers,
  } = params;

  return withTransaction(async (tx) => {
    const shift = await tx.shift.findFirst({
      where: { id: shiftId, merchantId },
    });
    if (!shift) {
      throw new AppError("NOT_FOUND", "Shift tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (shift.status !== "OPEN") {
      throw new AppError("CONFLICT", "Shift sudah ditutup", {
        httpStatus: 409,
      });
    }
    if (shift.cashierUserId !== userId && !canCloseOthers) {
      throw new AppError(
        "FORBIDDEN",
        "Anda hanya dapat menutup shift milik sendiri",
        { httpStatus: 403 },
      );
    }

    const expectedCash = await computeExpectedCash(tx, shift.id);
    const actual = new D(actualCash);
    const difference = actual.minus(expectedCash);

    const updated = await tx.shift.update({
      where: { id: shift.id },
      data: {
        status: "CLOSED",
        closedAt: new Date(),
        expectedCash,
        actualCash: actual,
        cashDifference: difference,
        notes: notes ?? shift.notes,
      },
      include: {
        outlet: { select: { id: true, name: true, code: true } },
        cashier: { select: { id: true, name: true } },
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: shift.outletId,
      type: "SHIFT_CLOSED",
      description: `Shift ditutup, selisih kas ${difference.toString()}`,
      actorUserId: userId,
      metadata: {
        expectedCash: expectedCash.toString(),
        actualCash: actual.toString(),
        difference: difference.toString(),
      },
    });
    await recordAudit(tx, {
      merchantId,
      outletId: shift.outletId,
      actorUserId: userId,
      action: "shift.closed",
      entityType: "Shift",
      entityId: shift.id,
      beforeData: { status: "OPEN", openingCash: shift.openingCash.toString() },
      afterData: {
        status: "CLOSED",
        expectedCash: expectedCash.toString(),
        actualCash: actual.toString(),
        cashDifference: difference.toString(),
      },
      headers,
    });

    return mapShift(updated);
  });
}

export async function listShifts(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  canViewAll: boolean;
  userId: string;
  input: { outletId?: string; page: number; pageSize: number };
}) {
  const { merchantId, allowedOutletIds, canViewAll, userId, input } = params;

  if (
    input.outletId &&
    allowedOutletIds !== null &&
    !allowedOutletIds.includes(input.outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }

  const where: Prisma.ShiftWhereInput = {
    merchantId,
    ...(canViewAll ? {} : { cashierUserId: userId }),
    ...(input.outletId
      ? { outletId: input.outletId }
      : allowedOutletIds !== null && canViewAll
        ? { outletId: { in: allowedOutletIds } }
        : {}),
  };

  const [items, total] = await Promise.all([
    db.shift.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true, code: true } },
        cashier: { select: { id: true, name: true } },
      },
      orderBy: { openedAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.shift.count({ where }),
  ]);

  return {
    items: items.map(mapShift),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function getShift(params: {
  merchantId: string;
  shiftId: string;
  allowedOutletIds: string[] | null;
  canViewAll: boolean;
  userId: string;
}) {
  const shift = await db.shift.findFirst({
    where: { id: params.shiftId, merchantId: params.merchantId },
    include: {
      outlet: { select: { id: true, name: true, code: true } },
      cashier: { select: { id: true, name: true } },
    },
  });
  if (!shift) {
    throw new AppError("NOT_FOUND", "Shift tidak ditemukan", {
      httpStatus: 404,
    });
  }
  if (!params.canViewAll && shift.cashierUserId !== params.userId) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke shift ini", {
      httpStatus: 403,
    });
  }
  if (
    params.allowedOutletIds !== null &&
    !params.allowedOutletIds.includes(shift.outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }

  const expectedCash =
    shift.status === "OPEN"
      ? await computeExpectedCash(db, shift.id)
      : shift.expectedCash;

  return {
    ...mapShift(shift),
    expectedCash: expectedCash?.toString() ?? null,
  };
}

export async function addCashMovement(params: {
  merchantId: string;
  shiftId: string;
  type: "CASH_IN" | "CASH_OUT";
  amount: string;
  reason: string;
  notes?: string;
  userId: string;
  canManageOthers: boolean;
  headers: Headers;
}) {
  const { merchantId, shiftId, type, amount, reason, notes, userId } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const shift = await tx.shift.findFirst({
      where: { id: shiftId, merchantId },
    });
    if (!shift) {
      throw new AppError("NOT_FOUND", "Shift tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (shift.status !== "OPEN") {
      throw new AppError("CONFLICT", "Hanya shift aktif yang dapat diubah", {
        httpStatus: 409,
      });
    }
    if (shift.cashierUserId !== userId && !params.canManageOthers) {
      throw new AppError("FORBIDDEN", "Tidak ada akses ke shift ini", {
        httpStatus: 403,
      });
    }

    const signedAmount = type === "CASH_IN" ? amount : `-${amount}`;
    const noteText = notes ? `${reason} - ${notes}` : reason;
    const movement = await tx.cashMovement.create({
      data: {
        merchantId,
        outletId: shift.outletId,
        shiftId: shift.id,
        type,
        amount: signedAmount,
        referenceType: "CASH_MOVEMENT",
        referenceId: shift.id,
        notes: noteText,
        createdByUserId: userId,
      },
    });

    await recordActivity(tx, {
      merchantId,
      outletId: shift.outletId,
      type: "SETTINGS_CHANGED",
      description:
        type === "CASH_IN"
          ? `Kas masuk ${amount} pada shift`
          : `Kas keluar ${amount} pada shift`,
      actorUserId: userId,
      metadata: { shiftId: shift.id, type, amount, reason },
    });
    await recordAudit(tx, {
      merchantId,
      outletId: shift.outletId,
      actorUserId: userId,
      action: "shift.cash_movement",
      entityType: "Shift",
      entityId: shift.id,
      afterData: { type, amount: signedAmount, reason },
      headers: params.headers,
    });

    return {
      id: movement.id,
      type,
      amount: signedAmount,
      shiftId: shift.id,
    };
  });
}

export async function listCashMovements(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  canViewAll: boolean;
  userId: string;
  input: {
    shiftId?: string;
    page: number;
    pageSize: number;
  };
}) {
  const { merchantId, allowedOutletIds, canViewAll, userId, input } = params;

  if (input.shiftId) {
    const shift = await db.shift.findFirst({
      where: { id: input.shiftId, merchantId },
      select: { outletId: true, cashierUserId: true },
    });
    if (!shift) {
      throw new AppError("NOT_FOUND", "Shift tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (
      allowedOutletIds !== null &&
      !allowedOutletIds.includes(shift.outletId)
    ) {
      throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
        httpStatus: 403,
      });
    }
    if (!canViewAll && shift.cashierUserId !== userId) {
      throw new AppError("FORBIDDEN", "Tidak ada akses ke shift ini", {
        httpStatus: 403,
      });
    }
  }

  const where: Prisma.CashMovementWhereInput = {
    merchantId,
    ...(input.shiftId ? { shiftId: input.shiftId } : {}),
    ...(allowedOutletIds !== null
      ? { outletId: { in: allowedOutletIds } }
      : {}),
    ...(canViewAll ? {} : { shift: { cashierUserId: userId } }),
  };

  const [items, total] = await Promise.all([
    db.cashMovement.findMany({
      where,
      include: {
        outlet: { select: { id: true, name: true, code: true } },
        createdBy: { select: { id: true, name: true } },
        shift: { select: { id: true, cashierUserId: true, status: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.cashMovement.count({ where }),
  ]);

  return {
    items: items.map((movement) => ({
      id: movement.id,
      shiftId: movement.shiftId,
      outletId: movement.outletId,
      outletName: movement.outlet.name,
      type: movement.type,
      amount: movement.amount.toString(),
      notes: movement.notes,
      createdByName: movement.createdBy.name,
      createdAt: movement.createdAt,
    })),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}
