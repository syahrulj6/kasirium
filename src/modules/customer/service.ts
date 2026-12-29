import type { Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";
import { withTransaction } from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { assertWritable } from "~/modules/billing/entitlement";
import type {
  CreateCustomerInput,
  UpdateCustomerInput,
} from "~/modules/customer/schemas";

function mapCustomer(customer: {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  creditLimit: Prisma.Decimal;
  isActive: boolean;
  createdAt: Date;
}) {
  return {
    id: customer.id,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    address: customer.address,
    notes: customer.notes,
    creditLimit: customer.creditLimit.toString(),
    isActive: customer.isActive,
    createdAt: customer.createdAt,
  };
}

export async function listCustomers(params: {
  merchantId: string;
  input: {
    search?: string;
    page: number;
    pageSize: number;
  };
}) {
  const where: Prisma.CustomerWhereInput = {
    merchantId: params.merchantId,
    deletedAt: null,
    ...(params.input.search
      ? {
          OR: [
            {
              name: {
                contains: params.input.search,
                mode: "insensitive",
              },
            },
            {
              phone: {
                contains: params.input.search,
                mode: "insensitive",
              },
            },
            {
              email: {
                contains: params.input.search,
                mode: "insensitive",
              },
            },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    db.customer.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (params.input.page - 1) * params.input.pageSize,
      take: params.input.pageSize,
    }),
    db.customer.count({ where }),
  ]);

  return {
    items: items.map(mapCustomer),
    total,
    page: params.input.page,
    pageSize: params.input.pageSize,
  };
}

export async function createCustomer(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: CreateCustomerInput;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const customer = await tx.customer.create({
      data: {
        merchantId: params.merchantId,
        name: params.input.name,
        phone: params.input.phone ?? null,
        email: params.input.email ?? null,
        address: params.input.address ?? null,
        notes: params.input.notes ?? null,
        creditLimit: params.input.creditLimit,
      },
    });

    await recordActivity(tx, {
      merchantId: params.merchantId,
      type: "CUSTOMER_CREATED",
      description: `Pelanggan ${customer.name} ditambahkan`,
      actorUserId: params.userId,
      customerId: customer.id,
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "customer.created",
      entityType: "Customer",
      entityId: customer.id,
      afterData: {
        name: customer.name,
        creditLimit: customer.creditLimit.toString(),
      },
      headers: params.headers,
    });

    return { id: customer.id };
  });
}

export async function updateCustomer(params: {
  merchantId: string;
  customerId: string;
  userId: string;
  headers: Headers;
  input: UpdateCustomerInput;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const existing = await tx.customer.findFirst({
      where: {
        id: params.customerId,
        merchantId: params.merchantId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Pelanggan tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const updated = await tx.customer.update({
      where: { id: existing.id },
      data: {
        ...(params.input.name !== undefined ? { name: params.input.name } : {}),
        ...(params.input.phone !== undefined
          ? { phone: params.input.phone }
          : {}),
        ...(params.input.email !== undefined
          ? { email: params.input.email }
          : {}),
        ...(params.input.address !== undefined
          ? { address: params.input.address }
          : {}),
        ...(params.input.notes !== undefined
          ? { notes: params.input.notes }
          : {}),
        ...(params.input.creditLimit !== undefined
          ? { creditLimit: params.input.creditLimit }
          : {}),
        ...(params.input.isActive !== undefined
          ? { isActive: params.input.isActive }
          : {}),
      },
    });

    await recordActivity(tx, {
      merchantId: params.merchantId,
      type: "CUSTOMER_UPDATED",
      description: `Pelanggan ${updated.name} diperbarui`,
      actorUserId: params.userId,
      customerId: updated.id,
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "customer.updated",
      entityType: "Customer",
      entityId: existing.id,
      beforeData: {
        name: existing.name,
        creditLimit: existing.creditLimit.toString(),
        isActive: existing.isActive,
      },
      afterData: {
        name: updated.name,
        creditLimit: updated.creditLimit.toString(),
        isActive: updated.isActive,
      },
      headers: params.headers,
    });

    return { id: updated.id };
  });
}

export async function archiveCustomer(params: {
  merchantId: string;
  customerId: string;
  userId: string;
  headers: Headers;
}) {
  await assertWritable(params.merchantId);
  return withTransaction(async (tx) => {
    const existing = await tx.customer.findFirst({
      where: {
        id: params.customerId,
        merchantId: params.merchantId,
        deletedAt: null,
      },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Pelanggan tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const activeDebt = await tx.debt.findFirst({
      where: {
        customerId: existing.id,
        merchantId: params.merchantId,
        status: { in: ["OPEN", "PARTIAL"] },
      },
      select: { id: true },
    });
    if (activeDebt) {
      throw new AppError("CONFLICT", "Pelanggan masih memiliki piutang aktif", {
        httpStatus: 409,
      });
    }

    await tx.customer.update({
      where: { id: existing.id },
      data: { deletedAt: new Date(), isActive: false },
    });

    await recordActivity(tx, {
      merchantId: params.merchantId,
      type: "CUSTOMER_UPDATED",
      description: `Pelanggan ${existing.name} diarsipkan`,
      actorUserId: params.userId,
      customerId: existing.id,
    });
    await recordAudit(tx, {
      merchantId: params.merchantId,
      actorUserId: params.userId,
      action: "customer.archived",
      entityType: "Customer",
      entityId: existing.id,
      beforeData: { isActive: existing.isActive },
      afterData: { isActive: false },
      headers: params.headers,
    });

    return { id: existing.id };
  });
}
