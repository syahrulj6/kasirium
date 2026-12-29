import type { ActivityType, Prisma } from "~/generated/prisma/client";
import { getClientIp } from "~/server/trpc/rate-limit";

export type ActivityInput = {
  merchantId: string;
  outletId?: string | null;
  type: ActivityType;
  description: string;
  metadata?: Prisma.InputJsonValue;
  actorUserId?: string | null;
  saleId?: string | null;
  productId?: string | null;
  customerId?: string | null;
};

export async function recordActivity(
  tx: Prisma.TransactionClient,
  input: ActivityInput,
): Promise<void> {
  await tx.activity.create({
    data: {
      merchantId: input.merchantId,
      outletId: input.outletId ?? null,
      type: input.type,
      description: input.description,
      metadata: input.metadata,
      actorUserId: input.actorUserId ?? null,
      saleId: input.saleId ?? null,
      productId: input.productId ?? null,
      customerId: input.customerId ?? null,
    },
  });
}

export type AuditInput = {
  merchantId?: string | null;
  outletId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: Prisma.InputJsonValue;
  afterData?: Prisma.InputJsonValue;
  headers?: Headers | null;
};

export async function recordAudit(
  tx: Prisma.TransactionClient,
  input: AuditInput,
): Promise<void> {
  const headers = input.headers ?? null;
  await tx.auditLog.create({
    data: {
      merchantId: input.merchantId ?? null,
      outletId: input.outletId ?? null,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      beforeData: input.beforeData,
      afterData: input.afterData,
      ip: headers ? getClientIp(headers) : null,
      userAgent: headers?.get("user-agent")?.slice(0, 500) ?? null,
    },
  });
}
