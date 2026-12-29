import { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";
import {
  withTransaction,
  type TransactionClient,
} from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { assertWritable } from "~/modules/billing/entitlement";
import { roundMoney } from "~/modules/sales/calculator";

const D = Prisma.Decimal;

export async function getOutstandingDebt(
  client: TransactionClient | typeof db,
  params: { merchantId: string; customerId: string },
): Promise<Prisma.Decimal> {
  const result = await client.debt.aggregate({
    where: {
      merchantId: params.merchantId,
      customerId: params.customerId,
      status: { in: ["OPEN", "PARTIAL"] },
    },
    _sum: { remainingAmount: true },
  });
  return result._sum.remainingAmount ?? new D(0);
}

export async function listDebts(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: {
    outletId?: string;
    status?: "OPEN" | "PARTIAL" | "PAID" | "VOID";
    customerId?: string;
    search?: string;
    page: number;
    pageSize: number;
  };
}) {
  const { merchantId, allowedOutletIds, input } = params;

  if (
    input.outletId &&
    allowedOutletIds !== null &&
    !allowedOutletIds.includes(input.outletId)
  ) {
    throw new AppError("FORBIDDEN", "Tidak ada akses ke outlet ini", {
      httpStatus: 403,
    });
  }

  const where: Prisma.DebtWhereInput = {
    merchantId,
    ...(input.outletId
      ? { outletId: input.outletId }
      : allowedOutletIds !== null
        ? { outletId: { in: allowedOutletIds } }
        : {}),
    ...(input.status ? { status: input.status } : {}),
    ...(input.customerId ? { customerId: input.customerId } : {}),
    ...(input.search
      ? {
          OR: [
            {
              customer: {
                name: { contains: input.search, mode: "insensitive" },
              },
            },
            {
              sale: {
                receiptNo: { contains: input.search, mode: "insensitive" },
              },
            },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.debt.findMany({
      where,
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        sale: { select: { id: true, receiptNo: true, soldAt: true } },
        outlet: { select: { id: true, name: true, code: true } },
        payments: {
          include: {
            paymentMethod: { select: { name: true, code: true } },
            receivedBy: { select: { name: true } },
          },
          orderBy: { paidAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.debt.count({ where }),
  ]);

  return {
    items: items.map((debt) => ({
      id: debt.id,
      saleId: debt.saleId,
      receiptNo: debt.sale.receiptNo,
      soldAt: debt.sale.soldAt,
      outletId: debt.outletId,
      outletName: debt.outlet.name,
      customerId: debt.customerId,
      customerName: debt.customer.name,
      customerPhone: debt.customer.phone,
      originalAmount: debt.originalAmount.toString(),
      paidAmount: debt.paidAmount.toString(),
      remainingAmount: debt.remainingAmount.toString(),
      status: debt.status,
      dueDate: debt.dueDate,
      createdAt: debt.createdAt,
      payments: debt.payments.map((payment) => ({
        id: payment.id,
        amount: payment.amount.toString(),
        paidAt: payment.paidAt,
        paymentMethodName: payment.paymentMethod.name,
        receivedByName: payment.receivedBy.name,
        notes: payment.notes,
      })),
    })),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function payDebt(params: {
  merchantId: string;
  outletId: string;
  userId: string;
  headers: Headers;
  input: {
    debtId: string;
    amount: string;
    paymentMethodId: string;
    referenceNo?: string;
    notes?: string;
    idempotencyKey?: string;
  };
}) {
  const { merchantId, outletId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    if (input.idempotencyKey) {
      const existing = await tx.debtPayment.findUnique({
        where: {
          outletId_idempotencyKey: {
            outletId,
            idempotencyKey: input.idempotencyKey,
          },
        },
      });
      if (existing) {
        return {
          id: existing.id,
          amount: existing.amount.toString(),
        };
      }
    }

    const debt = await tx.debt.findFirst({
      where: { id: input.debtId, merchantId },
    });
    if (!debt) {
      throw new AppError("NOT_FOUND", "Piutang tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (debt.status === "VOID" || debt.status === "PAID") {
      throw new AppError("CONFLICT", "Piutang sudah lunas atau dibatalkan", {
        httpStatus: 409,
      });
    }

    const amount = roundMoney(input.amount);
    if (amount.lte(0)) {
      throw new AppError(
        "BAD_REQUEST",
        "Nominal pembayaran harus lebih dari 0",
      );
    }
    if (amount.gt(debt.remainingAmount)) {
      throw new AppError(
        "DEBT_OVERPAYMENT",
        "Nominal pembayaran melebihi sisa piutang",
        {
          httpStatus: 409,
          details: { remainingAmount: debt.remainingAmount.toString() },
        },
      );
    }

    const method = await tx.paymentMethod.findFirst({
      where: {
        id: input.paymentMethodId,
        isActive: true,
        OR: [{ merchantId: null }, { merchantId }],
      },
    });
    if (!method) {
      throw new AppError("NOT_FOUND", "Metode pembayaran tidak ditemukan", {
        httpStatus: 404,
      });
    }
    if (method.type === "CREDIT") {
      throw new AppError(
        "BAD_REQUEST",
        "Metode kredit tidak dapat digunakan untuk membayar piutang",
      );
    }

    const newPaid = debt.paidAmount.plus(amount);
    const newRemaining = debt.remainingAmount.minus(amount);
    const newStatus = newRemaining.lte(0) ? "PAID" : "PARTIAL";

    const title = await tx.debtPayment.create({
      data: {
        merchantId,
        outletId,
        debtId: debt.id,
        paymentMethodId: method.id,
        receivedByUserId: userId,
        amount,
        notes: input.notes ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
      },
    });

    await tx.debt.update({
      where: { id: debt.id },
      data: {
        paidAmount: newPaid,
        remainingAmount: newRemaining,
        status: newStatus,
      },
    });

    if (method.type === "CASH") {
      const shift = await tx.shift.findFirst({
        where: { outletId, status: "OPEN" },
        orderBy: { openedAt: "desc" },
      });
      if (shift) {
        await tx.cashMovement.create({
          data: {
            merchantId,
            outletId,
            shiftId: shift.id,
            type: "CASH_IN",
            amount,
            referenceType: "DEBT_PAYMENT",
            referenceId: title.id,
            notes: input.notes ?? "Pembayaran piutang",
            createdByUserId: userId,
          },
        });
      }
    }

    await recordActivity(tx, {
      merchantId,
      outletId,
      type: "DEBT_PAID",
      description: `Pembayaran piutang ${amount.toString()}`,
      actorUserId: userId,
      customerId: debt.customerId,
      metadata: {
        debtId: debt.id,
        amount: amount.toString(),
        status: newStatus,
      },
    });
    await recordAudit(tx, {
      merchantId,
      outletId,
      actorUserId: userId,
      action: "debt.paid",
      entityType: "Debt",
      entityId: debt.id,
      beforeData: {
        remainingAmount: debt.remainingAmount.toString(),
        status: debt.status,
      },
      afterData: {
        remainingAmount: newRemaining.toString(),
        status: newStatus,
      },
      headers,
    });

    return {
      id: title.id,
      amount: amount.toString(),
      remainingAmount: newRemaining.toString(),
      status: newStatus,
    };
  });
}
