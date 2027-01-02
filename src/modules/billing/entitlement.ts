import type { Prisma } from "~/generated/prisma/client";
import { getMonthRange } from "~/lib/timezone";
import { db } from "~/server/db";
import { AppError } from "~/server/errors";

const planInclude = {
  planFeatures: {
    include: { feature: true },
    orderBy: { feature: { code: "asc" } },
  },
} satisfies Prisma.PlanInclude;

const subscriptionInclude = {
  plan: { include: planInclude },
} satisfies Prisma.SubscriptionInclude;

export type PlanWithFeatures = Prisma.PlanGetPayload<{
  include: typeof planInclude;
}>;

export type SubscriptionWithPlan = Prisma.SubscriptionGetPayload<{
  include: typeof subscriptionInclude;
}>;

export type EffectiveStatus =
  "ACTIVE" | "TRIALING" | "PAST_DUE" | "CANCELED" | "EXPIRED" | "FREE_FALLBACK";

export type EffectiveSubscription = {
  merchantId: string;
  merchantStatus: "ACTIVE" | "SUSPENDED";
  subscription: SubscriptionWithPlan | null;
  plan: PlanWithFeatures;
  status: EffectiveStatus;
  isFallback: boolean;
  isWritable: boolean;
  blockReason: "SUSPENDED" | "PAST_DUE" | null;
  periodStart: Date | null;
  periodEnd: Date | null;
  pastDueSince: Date | null;
  graceEndsAt: Date | null;
};

export type FeatureEntitlement = {
  enabled: boolean;
  limitValue: number | null;
};

const SUBSCRIPTION_SATISFIED_STATUSES: ReadonlyArray<string> = [
  "ACTIVE",
  "TRIALING",
  "PAST_DUE",
];

async function getFreePlan(): Promise<PlanWithFeatures> {
  const plan = await db.plan.findUnique({
    where: { code: "FREE" },
    include: planInclude,
  });
  if (!plan) {
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "Plan FREE belum tersedia. Jalankan seed terlebih dahulu.",
      { httpStatus: 500 },
    );
  }
  return plan;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

export async function getEffectiveSubscription(
  merchantId: string,
  now: Date = new Date(),
): Promise<EffectiveSubscription> {
  const merchant = await db.merchant.findUnique({
    where: { id: merchantId },
    select: { status: true, deletedAt: true },
  });
  if (!merchant || merchant.deletedAt) {
    throw new AppError("NOT_FOUND", "Merchant tidak ditemukan", {
      httpStatus: 404,
    });
  }

  const freePlan = await getFreePlan();
  const subscription = await db.subscription.findFirst({
    where: { merchantId },
    orderBy: { createdAt: "desc" },
    include: subscriptionInclude,
  });

  const merchantStatus = merchant.status;
  const suspended = merchantStatus !== "ACTIVE";

  const fallback = (status: EffectiveStatus = "FREE_FALLBACK") =>
    ({
      merchantId,
      merchantStatus,
      subscription: null,
      plan: freePlan,
      status,
      isFallback: true,
      isWritable: !suspended,
      blockReason: suspended ? "SUSPENDED" : null,
      periodStart: null,
      periodEnd: null,
      pastDueSince: null,
      graceEndsAt: null,
    }) satisfies EffectiveSubscription;

  if (!subscription) {
    return fallback();
  }

  if (!SUBSCRIPTION_SATISFIED_STATUSES.includes(subscription.status)) {
    return fallback(subscription.status);
  }

  const plan = subscription.plan;
  const graceEndsAtFrom = (from: Date) => addDays(from, plan.gracePeriodDays);

  if (subscription.status === "ACTIVE" || subscription.status === "TRIALING") {
    if (subscription.currentPeriodEnd > now) {
      return {
        merchantId,
        merchantStatus,
        subscription,
        plan,
        status: subscription.status,
        isFallback: false,
        isWritable: !suspended,
        blockReason: suspended ? "SUSPENDED" : null,
        periodStart: subscription.currentPeriodStart,
        periodEnd: subscription.currentPeriodEnd,
        pastDueSince: subscription.pastDueSince,
        graceEndsAt: null,
      };
    }

    if (subscription.status === "TRIALING") {
      return fallback("EXPIRED");
    }

    const pastDueSince =
      subscription.pastDueSince ?? subscription.currentPeriodEnd;
    const graceEndsAt = graceEndsAtFrom(pastDueSince);
    const withinGrace = now <= graceEndsAt;

    return {
      merchantId,
      merchantStatus,
      subscription,
      plan,
      status: "PAST_DUE",
      isFallback: false,
      isWritable: !suspended && withinGrace,
      blockReason: suspended ? "SUSPENDED" : withinGrace ? null : "PAST_DUE",
      periodStart: subscription.currentPeriodStart,
      periodEnd: subscription.currentPeriodEnd,
      pastDueSince,
      graceEndsAt,
    };
  }

  // PAST_DUE
  const pastDueSince =
    subscription.pastDueSince ?? subscription.currentPeriodEnd;
  const graceEndsAt = graceEndsAtFrom(pastDueSince);
  const withinGrace = now <= graceEndsAt;

  return {
    merchantId,
    merchantStatus,
    subscription,
    plan,
    status: "PAST_DUE",
    isFallback: false,
    isWritable: !suspended && withinGrace,
    blockReason: suspended ? "SUSPENDED" : withinGrace ? null : "PAST_DUE",
    periodStart: subscription.currentPeriodStart,
    periodEnd: subscription.currentPeriodEnd,
    pastDueSince,
    graceEndsAt,
  };
}

export function getFeatureMap(
  plan: PlanWithFeatures,
): Record<string, FeatureEntitlement> {
  const map: Record<string, FeatureEntitlement> = {};
  for (const planFeature of plan.planFeatures) {
    map[planFeature.feature.code] = {
      enabled: planFeature.enabled,
      limitValue: planFeature.limitValue,
    };
  }
  return map;
}

export async function findUpgradePlanCode(
  featureCode: string,
): Promise<{ code: string; name: string } | null> {
  const plan = await db.plan.findFirst({
    where: {
      isActive: true,
      planFeatures: {
        some: {
          feature: { code: featureCode },
          enabled: true,
        },
      },
    },
    orderBy: { sortOrder: "asc" },
    select: { code: true, name: true },
  });
  return plan;
}

export async function hasFeature(
  merchantId: string,
  featureCode: string,
  now?: Date,
): Promise<boolean> {
  const effective = await getEffectiveSubscription(merchantId, now);
  const map = getFeatureMap(effective.plan);
  return Boolean(map[featureCode]?.enabled);
}

export async function assertFeature(
  merchantId: string,
  featureCode: string,
  message?: string,
): Promise<void> {
  const effective = await getEffectiveSubscription(merchantId);
  const map = getFeatureMap(effective.plan);
  if (!map[featureCode]?.enabled) {
    const upgradePlan = await findUpgradePlanCode(featureCode);
    throw new AppError(
      "FEATURE_NOT_AVAILABLE",
      message ?? `Fitur ${featureCode} tidak tersedia pada plan Anda`,
      {
        httpStatus: 402,
        details: {
          feature: featureCode,
          plan: effective.plan.code,
          upgradePlan,
        },
      },
    );
  }
}

export async function assertLimit(
  merchantId: string,
  featureCode: string,
  currentCount: number,
  delta = 1,
): Promise<void> {
  const effective = await getEffectiveSubscription(merchantId);
  const map = getFeatureMap(effective.plan);
  const entitlement = map[featureCode];

  if (!entitlement?.enabled || entitlement.limitValue === null) return;
  if (currentCount + delta <= entitlement.limitValue) return;

  const upgradePlan = await findUpgradePlanCode(featureCode);
  throw new AppError(
    "PLAN_LIMIT_EXCEEDED",
    `Batas plan untuk ${featureCode} tercapai (${entitlement.limitValue})`,
    {
      httpStatus: 402,
      details: {
        feature: featureCode,
        limit: entitlement.limitValue,
        current: currentCount,
        requested: delta,
        plan: effective.plan.code,
        upgradePlan,
      },
    },
  );
}

export async function assertWritable(merchantId: string): Promise<void> {
  const effective = await getEffectiveSubscription(merchantId);
  if (effective.isWritable) return;

  if (effective.blockReason === "SUSPENDED") {
    throw new AppError(
      "MERCHANT_SUSPENDED",
      "Merchant sedang ditangguhkan. Hubungi admin platform.",
      { httpStatus: 403 },
    );
  }

  const upgradePlan = await findUpgradePlanCode("sale_monthly_limit");
  throw new AppError(
    "SUBSCRIPTION_PAST_DUE",
    "Langganan melewati masa tenggang. Perpanjang langganan untuk melanjutkan transaksi.",
    {
      httpStatus: 402,
      details: { plan: effective.plan.code, upgradePlan },
    },
  );
}

export async function getUsage(merchantId: string, now: Date = new Date()) {
  const merchant = await db.merchant.findUnique({
    where: { id: merchantId },
    select: { timezone: true },
  });
  const timezone = merchant?.timezone ?? "UTC";
  const { start, end } = getMonthRange(timezone, now);

  const [outletCount, memberCount, saleCount] = await Promise.all([
    db.outlet.count({ where: { merchantId, deletedAt: null } }),
    db.member.count({ where: { merchantId, status: "ACTIVE" } }),
    db.sale.count({
      where: {
        merchantId,
        status: { notIn: ["VOID", "PENDING_PAYMENT"] },
        soldAt: { gte: start, lt: end },
      },
    }),
  ]);

  return { outletCount, memberCount, saleCount };
}
