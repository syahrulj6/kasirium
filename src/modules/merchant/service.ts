import type { Prisma } from "~/generated/prisma/client";
import { slugify } from "~/lib/slug";
import { db } from "~/server/db";
import {
  withTransaction,
  type TransactionClient,
} from "~/server/db/transaction";
import { AppError } from "~/server/errors";
import { recordActivity, recordAudit } from "~/server/audit";
import { assertLimit, assertWritable } from "~/modules/billing/entitlement";
import { createStockBalancesForOutlet } from "~/modules/inventory/service";
import type {
  OnboardingInput,
  UpdateMerchantInput,
} from "~/modules/merchant/schemas";

async function generateUniqueSlug(
  tx: TransactionClient,
  name: string,
): Promise<string> {
  const base = slugify(name) || "merchant";
  let candidate = base;
  let suffix = 2;

  while (
    await tx.merchant.findUnique({
      where: { slug: candidate },
      select: { id: true },
    })
  ) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }

  return candidate;
}

function assertTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format(new Date());
  } catch {
    throw new AppError("BAD_REQUEST", "Timezone tidak valid");
  }
}

function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  result.setMonth(result.getMonth() + months);
  return result;
}

export async function onboardMerchant(params: {
  userId: string;
  headers: Headers;
  input: OnboardingInput;
}) {
  const { userId, headers, input } = params;
  assertTimezone(input.timezone);

  return withTransaction(async (tx) => {
    const ownerRole = await tx.role.findFirst({
      where: { merchantId: null, code: "OWNER" },
      select: { id: true },
    });
    if (!ownerRole) {
      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "Role sistem OWNER belum tersedia. Jalankan seed terlebih dahulu.",
        { httpStatus: 500 },
      );
    }

    const slug = await generateUniqueSlug(tx, input.name);
    const outletCode = input.outletCode.trim().toUpperCase();

    const merchant = await tx.merchant.create({
      data: {
        name: input.name,
        slug,
        ownerUserId: userId,
        address: input.address ?? null,
        phone: input.phone ?? null,
        timezone: input.timezone,
        requireShift: input.requireShift,
      },
    });

    const outlet = await tx.outlet.create({
      data: {
        merchantId: merchant.id,
        code: outletCode,
        name: input.outletName,
        address: input.outletAddress ?? null,
        phone: input.outletPhone ?? null,
        isDefault: true,
        isActive: true,
      },
    });

    await tx.member.create({
      data: {
        merchantId: merchant.id,
        userId,
        roleId: ownerRole.id,
        status: "ACTIVE",
        joinedAt: new Date(),
      },
    });

    const planCode = process.env.BILLING_DEFAULT_PLAN ?? "FREE";
    const plan = await tx.plan.findUnique({
      where: { code: planCode },
      select: { id: true, trialDays: true },
    });
    if (plan) {
      const now = new Date();
      const isTrial = plan.trialDays > 0;
      const periodEnd = isTrial
        ? new Date(now.getTime() + plan.trialDays * 24 * 60 * 60 * 1000)
        : addMonths(now, 1);

      await tx.subscription.create({
        data: {
          merchantId: merchant.id,
          planId: plan.id,
          status: isTrial ? "TRIALING" : "ACTIVE",
          billingCycle: "MONTHLY",
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          trialEndsAt: isTrial ? periodEnd : null,
        },
      });
    }

    await recordActivity(tx, {
      merchantId: merchant.id,
      outletId: outlet.id,
      type: "MEMBER_JOINED",
      description: `Merchant ${merchant.name} dibuat`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId: merchant.id,
      outletId: outlet.id,
      actorUserId: userId,
      action: "merchant.created",
      entityType: "Merchant",
      entityId: merchant.id,
      afterData: {
        name: merchant.name,
        slug: merchant.slug,
        outletCode: outlet.code,
      },
      headers,
    });

    return {
      merchantId: merchant.id,
      merchantSlug: merchant.slug,
      outletId: outlet.id,
    };
  });
}

export async function getMerchant(params: { merchantId: string }) {
  const merchant = await db.merchant.findFirst({
    where: {
      id: params.merchantId,
      deletedAt: null,
      status: "ACTIVE",
    },
    select: {
      id: true,
      name: true,
      slug: true,
      address: true,
      phone: true,
      timezone: true,
      currency: true,
      taxInclusiveDefault: true,
      requireShift: true,
      receiptFooter: true,
    },
  });

  if (!merchant) {
    throw new AppError("NOT_FOUND", "Merchant tidak ditemukan", {
      httpStatus: 404,
    });
  }

  return merchant;
}

export async function updateMerchant(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: UpdateMerchantInput;
}) {
  const { merchantId, userId, headers, input } = params;
  if (input.timezone) assertTimezone(input.timezone);
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const existing = await tx.merchant.findFirst({
      where: { id: merchantId, deletedAt: null, status: "ACTIVE" },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Merchant tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const data: Prisma.MerchantUpdateInput = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
      ...(input.taxInclusiveDefault !== undefined
        ? { taxInclusiveDefault: input.taxInclusiveDefault }
        : {}),
      ...(input.requireShift !== undefined
        ? { requireShift: input.requireShift }
        : {}),
      ...(input.receiptFooter !== undefined
        ? { receiptFooter: input.receiptFooter }
        : {}),
    };

    const updated = await tx.merchant.update({
      where: { id: existing.id },
      data,
    });

    await recordActivity(tx, {
      merchantId,
      type: "SETTINGS_CHANGED",
      description: "Pengaturan merchant diperbarui",
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      actorUserId: userId,
      action: "merchant.updated",
      entityType: "Merchant",
      entityId: merchantId,
      beforeData: {
        name: existing.name,
        timezone: existing.timezone,
        requireShift: existing.requireShift,
      },
      afterData: {
        name: updated.name,
        timezone: updated.timezone,
        requireShift: updated.requireShift,
      },
      headers,
    });

    return { id: updated.id };
  });
}

export async function listOutlets(params: {
  merchantId: string;
  allowedOutletIds: string[] | null;
}) {
  const outlets = await db.outlet.findMany({
    where: {
      merchantId: params.merchantId,
      deletedAt: null,
      ...(params.allowedOutletIds !== null
        ? { id: { in: params.allowedOutletIds } }
        : {}),
    },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  });

  return outlets.map((outlet) => ({
    id: outlet.id,
    code: outlet.code,
    name: outlet.name,
    address: outlet.address,
    phone: outlet.phone,
    isActive: outlet.isActive,
    isDefault: outlet.isDefault,
  }));
}

export async function createOutlet(params: {
  merchantId: string;
  userId: string;
  headers: Headers;
  input: {
    code: string;
    name: string;
    address?: string;
    phone?: string;
    isDefault?: boolean;
  };
}) {
  const { merchantId, userId, headers, input } = params;
  await assertWritable(merchantId);
  const currentOutletCount = await db.outlet.count({
    where: { merchantId, deletedAt: null },
  });
  await assertLimit(merchantId, "outlet_limit", currentOutletCount, 1);

  return withTransaction(async (tx) => {
    const code = input.code.trim().toUpperCase();
    const duplicate = await tx.outlet.findUnique({
      where: { merchantId_code: { merchantId, code } },
      select: { id: true },
    });
    if (duplicate) {
      throw new AppError("CONFLICT", "Kode outlet sudah digunakan", {
        httpStatus: 409,
      });
    }

    if (input.isDefault) {
      await tx.outlet.updateMany({
        where: { merchantId, isDefault: true },
        data: { isDefault: false },
      });
    }

    const outlet = await tx.outlet.create({
      data: {
        merchantId,
        code,
        name: input.name,
        address: input.address ?? null,
        phone: input.phone ?? null,
        isDefault: input.isDefault ?? false,
      },
    });

    await createStockBalancesForOutlet(tx, {
      merchantId,
      outletId: outlet.id,
    });

    await recordActivity(tx, {
      merchantId,
      outletId: outlet.id,
      type: "SETTINGS_CHANGED",
      description: `Outlet ${outlet.name} dibuat`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId: outlet.id,
      actorUserId: userId,
      action: "outlet.created",
      entityType: "Outlet",
      entityId: outlet.id,
      afterData: { code: outlet.code, name: outlet.name },
      headers,
    });

    return { id: outlet.id };
  });
}

export async function updateOutlet(params: {
  merchantId: string;
  outletId: string;
  userId: string;
  headers: Headers;
  input: {
    name?: string;
    address?: string | null;
    phone?: string | null;
    isActive?: boolean;
    isDefault?: boolean;
  };
}) {
  const { merchantId, outletId, userId, headers, input } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const existing = await tx.outlet.findFirst({
      where: { id: outletId, merchantId, deletedAt: null },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Outlet tidak ditemukan", {
        httpStatus: 404,
      });
    }

    if (input.isDefault) {
      await tx.outlet.updateMany({
        where: { merchantId, isDefault: true, id: { not: outletId } },
        data: { isDefault: false },
      });
    }

    const updated = await tx.outlet.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.isDefault !== undefined
          ? { isDefault: input.isDefault }
          : {}),
      },
    });

    await recordAudit(tx, {
      merchantId,
      outletId,
      actorUserId: userId,
      action: "outlet.updated",
      entityType: "Outlet",
      entityId: outletId,
      beforeData: { name: existing.name, isActive: existing.isActive },
      afterData: { name: updated.name, isActive: updated.isActive },
      headers,
    });

    return { id: updated.id };
  });
}

export async function archiveOutlet(params: {
  merchantId: string;
  outletId: string;
  userId: string;
  headers: Headers;
}) {
  const { merchantId, outletId, userId, headers } = params;
  await assertWritable(merchantId);

  return withTransaction(async (tx) => {
    const existing = await tx.outlet.findFirst({
      where: { id: outletId, merchantId, deletedAt: null },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Outlet tidak ditemukan", {
        httpStatus: 404,
      });
    }

    const activeOutlets = await tx.outlet.findMany({
      where: { merchantId, deletedAt: null, isActive: true },
      select: { id: true },
    });
    if (activeOutlets.length <= 1) {
      throw new AppError("BAD_REQUEST", "Minimal harus ada satu outlet aktif");
    }

    await tx.outlet.update({
      where: { id: existing.id },
      data: { deletedAt: new Date(), isActive: false, isDefault: false },
    });

    if (existing.isDefault) {
      const replacement = activeOutlets.find(
        (outlet) => outlet.id !== existing.id,
      );
      if (replacement) {
        await tx.outlet.update({
          where: { id: replacement.id },
          data: { isDefault: true },
        });
      }
    }

    await recordActivity(tx, {
      merchantId,
      outletId,
      type: "SETTINGS_CHANGED",
      description: `Outlet ${existing.name} diarsipkan`,
      actorUserId: userId,
    });
    await recordAudit(tx, {
      merchantId,
      outletId,
      actorUserId: userId,
      action: "outlet.archived",
      entityType: "Outlet",
      entityId: outletId,
      beforeData: { name: existing.name, isActive: existing.isActive },
      afterData: { isActive: false, deletedAt: new Date().toISOString() },
      headers,
    });

    return { id: outletId };
  });
}
