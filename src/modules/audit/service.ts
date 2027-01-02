import type { ActivityType, Prisma } from "~/generated/prisma/client";
import { db } from "~/server/db";
import { AppError } from "~/server/errors";

function dateFilter(input: { dateFrom?: string; dateTo?: string }) {
  if (!input.dateFrom && !input.dateTo) return undefined;
  const filter: { gte?: Date; lte?: Date } = {};
  if (input.dateFrom) {
    const from = new Date(input.dateFrom);
    if (Number.isNaN(from.getTime())) {
      throw new AppError("BAD_REQUEST", "Tanggal mulai tidak valid");
    }
    filter.gte = from;
  }
  if (input.dateTo) {
    const to = new Date(input.dateTo);
    if (Number.isNaN(to.getTime())) {
      throw new AppError("BAD_REQUEST", "Tanggal akhir tidak valid");
    }
    filter.lte = to;
  }
  return filter;
}

export async function listActivity(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
  input: {
    outletId?: string;
    type?: string;
    dateFrom?: string;
    dateTo?: string;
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

  const createdFilter = dateFilter(input);
  const where: Prisma.ActivityWhereInput = {
    merchantId,
    ...(input.outletId
      ? { outletId: input.outletId }
      : allowedOutletIds !== null
        ? {
            OR: [{ outletId: { in: allowedOutletIds } }, { outletId: null }],
          }
        : {}),
    ...(input.type ? { type: input.type as ActivityType } : {}),
    ...(createdFilter ? { createdAt: createdFilter } : {}),
  };

  const [items, total] = await Promise.all([
    db.activity.findMany({
      where,
      include: {
        actor: { select: { id: true, name: true } },
        outlet: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
    }),
    db.activity.count({ where }),
  ]);

  return {
    items: items.map((activity) => ({
      id: activity.id,
      type: activity.type,
      description: activity.description,
      metadata: activity.metadata,
      actorName: activity.actor?.name ?? "Sistem",
      outletName: activity.outlet?.name ?? null,
      saleId: activity.saleId,
      productId: activity.productId,
      customerId: activity.customerId,
      createdAt: activity.createdAt,
    })),
    total,
    page: input.page,
    pageSize: input.pageSize,
  };
}

export async function listAuditLogs(params: {
  merchantId: string;
  input: {
    action?: string;
    entityType?: string;
    dateFrom?: string;
    dateTo?: string;
    page: number;
    pageSize: number;
  };
}) {
  const createdFilter = dateFilter(params.input);
  const where: Prisma.AuditLogWhereInput = {
    merchantId: params.merchantId,
    ...(params.input.action
      ? {
          action: {
            contains: params.input.action,
            mode: "insensitive",
          },
        }
      : {}),
    ...(params.input.entityType
      ? {
          entityType: {
            contains: params.input.entityType,
            mode: "insensitive",
          },
        }
      : {}),
    ...(createdFilter ? { createdAt: createdFilter } : {}),
  };

  const [items, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      include: {
        actor: { select: { id: true, name: true, email: true } },
        outlet: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (params.input.page - 1) * params.input.pageSize,
      take: params.input.pageSize,
    }),
    db.auditLog.count({ where }),
  ]);

  return {
    items: items.map((log) => ({
      id: log.id,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      beforeData: log.beforeData,
      afterData: log.afterData,
      ip: log.ip,
      userAgent: log.userAgent,
      actorName: log.actor?.name ?? "Sistem",
      actorEmail: log.actor?.email ?? null,
      outletName: log.outlet?.name ?? null,
      createdAt: log.createdAt,
    })),
    total,
    page: params.input.page,
    pageSize: params.input.pageSize,
  };
}
