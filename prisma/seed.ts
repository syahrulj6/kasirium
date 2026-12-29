import "dotenv/config";

import { PERMISSIONS, SYSTEM_ROLES } from "../src/server/auth/permissions";
import { auth } from "../src/server/auth/auth";
import { db } from "../src/server/db";

const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? "admin@local.test";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? "password123";
const CASHIER_EMAIL = process.env.CASHIER_EMAIL ?? "cashier@local.test";
const CASHIER_PASSWORD = process.env.CASHIER_PASSWORD ?? "password123";

async function ensureAuthUser(input: {
  email: string;
  password: string;
  name: string;
  username: string;
  isPlatformAdmin?: boolean;
}) {
  let user = await db.user.findUnique({ where: { email: input.email } });

  if (!user) {
    await auth.api.signUpEmail({
      body: {
        email: input.email,
        password: input.password,
        name: input.name,
        username: input.username,
      },
    });
    user = await db.user.findUniqueOrThrow({ where: { email: input.email } });
  }

  user = await db.user.update({
    where: { id: user.id },
    data: {
      name: input.name,
      username: input.username,
      emailVerified: true,
      isActive: true,
      isPlatformAdmin: input.isPlatformAdmin ?? false,
      lastLoginAt: new Date(),
    },
  });

  // Remove sessions created by the seed sign-up call; users should sign in normally.
  await db.session.deleteMany({ where: { userId: user.id } });

  return user;
}

async function ensureOpeningStock(input: {
  merchantId: string;
  outletId: string;
  productId: string;
  qty: string;
  createdByUserId: string;
}) {
  const existingOpening = await db.stockMovement.findFirst({
    where: {
      outletId: input.outletId,
      productId: input.productId,
      type: "OPENING",
      referenceType: "SEED",
    },
    select: { id: true },
  });
  if (existingOpening) return;

  await db.$transaction(async (tx) => {
    let balance = await tx.stockBalance.findUnique({
      where: {
        outletId_productId: {
          outletId: input.outletId,
          productId: input.productId,
        },
      },
    });

    if (!balance) {
      balance = await tx.stockBalance.create({
        data: {
          merchantId: input.merchantId,
          outletId: input.outletId,
          productId: input.productId,
          qtyOnHand: input.qty,
        },
      });
    }

    const movementSum = await tx.stockMovement.aggregate({
      where: {
        outletId: input.outletId,
        productId: input.productId,
      },
      _sum: { qty: true },
    });
    const openingQty = balance.qtyOnHand.minus(movementSum._sum.qty ?? 0);

    await tx.stockMovement.create({
      data: {
        merchantId: input.merchantId,
        outletId: input.outletId,
        productId: input.productId,
        type: "OPENING",
        qty: openingQty,
        balanceAfter: balance.qtyOnHand,
        referenceType: "SEED",
        notes: "Saldo awal seed",
        createdByUserId: input.createdByUserId,
      },
    });
  });
}

async function main() {
  console.log("Seeding permissions...");
  for (const permission of PERMISSIONS) {
    await db.permission.upsert({
      where: { code: permission.code },
      update: {
        module: permission.module,
        description: permission.description,
      },
      create: permission,
    });
  }

  console.log("Seeding system roles...");
  const permissionRows = await db.permission.findMany();
  const permissionByCode = new Map(permissionRows.map((p) => [p.code, p]));

  for (const roleDef of SYSTEM_ROLES) {
    const existingRole = await db.role.findFirst({
      where: { merchantId: null, code: roleDef.code },
    });
    const role = existingRole
      ? await db.role.update({
          where: { id: existingRole.id },
          data: { name: roleDef.name, isSystem: true },
        })
      : await db.role.create({
          data: {
            code: roleDef.code,
            name: roleDef.name,
            isSystem: true,
          },
        });

    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    await db.rolePermission.createMany({
      data: roleDef.permissions
        .map((code) => permissionByCode.get(code))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .map((permission) => ({
          roleId: role.id,
          permissionId: permission.id,
        })),
      skipDuplicates: true,
    });
  }

  console.log("Seeding billing catalog...");
  const features = [
    {
      code: "outlet_limit",
      name: "Batas Outlet",
      type: "LIMIT" as const,
      unit: "outlet",
      description: "Jumlah outlet aktif",
    },
    {
      code: "member_limit",
      name: "Batas Member",
      type: "LIMIT" as const,
      unit: "member",
      description: "Jumlah member aktif",
    },
    {
      code: "sale_monthly_limit",
      name: "Batas Transaksi Bulanan",
      type: "LIMIT" as const,
      unit: "sale_per_month",
      description: "Jumlah sale non-VOID per bulan",
    },
    {
      code: "multi_outlet",
      name: "Multi Outlet",
      type: "BOOLEAN" as const,
      unit: null,
      description: "Akses lebih dari satu outlet",
    },
    {
      code: "report_advanced",
      name: "Laporan Lanjutan",
      type: "BOOLEAN" as const,
      unit: null,
      description: "Laporan lengkap dan analitik",
    },
    {
      code: "report_export",
      name: "Export Laporan",
      type: "BOOLEAN" as const,
      unit: null,
      description: "Export CSV/PDF",
    },
    {
      code: "audit_log",
      name: "Audit Log",
      type: "BOOLEAN" as const,
      unit: null,
      description: "Akses audit log",
    },
    {
      code: "priority_support",
      name: "Prioritas Dukungan",
      type: "BOOLEAN" as const,
      unit: null,
      description: "Prioritas dukungan pelanggan",
    },
    {
      code: "custom_role",
      name: "Role Kustom",
      type: "BOOLEAN" as const,
      unit: null,
      description: "Role kustom per merchant",
    },
  ];

  for (const feature of features) {
    await db.feature.upsert({
      where: { code: feature.code },
      update: {
        name: feature.name,
        description: feature.description,
        type: feature.type,
        unit: feature.unit,
      },
      create: feature,
    });
  }

  const featureRows = await db.feature.findMany();
  const featureByCode = new Map(featureRows.map((f) => [f.code, f]));

  const plans = [
    {
      code: "FREE",
      name: "Starter",
      description: "Untuk usaha kecil yang baru mulai.",
      priceMonthly: "0",
      trialDays: 0,
      gracePeriodDays: 7,
      sortOrder: 1,
      features: {
        outlet_limit: { enabled: true, limitValue: 1 },
        member_limit: { enabled: true, limitValue: 2 },
        sale_monthly_limit: { enabled: true, limitValue: 100 },
        multi_outlet: { enabled: false, limitValue: null },
        report_advanced: { enabled: false, limitValue: null },
        report_export: { enabled: false, limitValue: null },
        audit_log: { enabled: false, limitValue: null },
        priority_support: { enabled: false, limitValue: null },
        custom_role: { enabled: false, limitValue: null },
      },
    },
    {
      code: "GROWTH",
      name: "Growth",
      description: "Untuk usaha yang berkembang dan multi-outlet.",
      priceMonthly: "99000",
      trialDays: 14,
      gracePeriodDays: 7,
      sortOrder: 2,
      features: {
        outlet_limit: { enabled: true, limitValue: 3 },
        member_limit: { enabled: true, limitValue: 10 },
        sale_monthly_limit: { enabled: true, limitValue: 10000 },
        multi_outlet: { enabled: true, limitValue: null },
        report_advanced: { enabled: true, limitValue: null },
        report_export: { enabled: true, limitValue: null },
        audit_log: { enabled: false, limitValue: null },
        priority_support: { enabled: false, limitValue: null },
        custom_role: { enabled: false, limitValue: null },
      },
    },
    {
      code: "PRO",
      name: "Pro",
      description: "Untuk usaha menengah dengan kebutuhan lengkap.",
      priceMonthly: "249000",
      trialDays: 14,
      gracePeriodDays: 7,
      sortOrder: 3,
      features: {
        outlet_limit: { enabled: true, limitValue: null },
        member_limit: { enabled: true, limitValue: null },
        sale_monthly_limit: { enabled: true, limitValue: null },
        multi_outlet: { enabled: true, limitValue: null },
        report_advanced: { enabled: true, limitValue: null },
        report_export: { enabled: true, limitValue: null },
        audit_log: { enabled: true, limitValue: null },
        priority_support: { enabled: true, limitValue: null },
        custom_role: { enabled: true, limitValue: null },
      },
    },
  ] as const;

  for (const planDef of plans) {
    const plan = await db.plan.upsert({
      where: { code: planDef.code },
      update: {
        name: planDef.name,
        description: planDef.description,
        priceMonthly: planDef.priceMonthly,
        trialDays: planDef.trialDays,
        gracePeriodDays: planDef.gracePeriodDays,
        sortOrder: planDef.sortOrder,
        isActive: true,
      },
      create: {
        code: planDef.code,
        name: planDef.name,
        description: planDef.description,
        priceMonthly: planDef.priceMonthly,
        trialDays: planDef.trialDays,
        gracePeriodDays: planDef.gracePeriodDays,
        sortOrder: planDef.sortOrder,
      },
    });

    await db.planFeature.deleteMany({ where: { planId: plan.id } });
    const planFeatureData = Object.entries(planDef.features)
      .map(([featureCode, value]) => {
        const feature = featureByCode.get(featureCode);
        if (!feature) return null;
        return {
          planId: plan.id,
          featureId: feature.id,
          enabled: value.enabled,
          limitValue: value.limitValue,
        };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row));
    await db.planFeature.createMany({
      data: planFeatureData,
      skipDuplicates: true,
    });
  }

  console.log("Seeding payment methods...");
  const paymentMethods = [
    { code: "CASH", name: "Tunai", type: "CASH" as const, sortOrder: 1 },
    { code: "QRIS", name: "QRIS", type: "NON_CASH" as const, sortOrder: 2 },
    {
      code: "BANK_TRANSFER",
      name: "Transfer Bank",
      type: "NON_CASH" as const,
      sortOrder: 3,
    },
    {
      code: "E_WALLET",
      name: "E-Wallet",
      type: "NON_CASH" as const,
      sortOrder: 4,
    },
    { code: "DEBT", name: "Hutang", type: "CREDIT" as const, sortOrder: 5 },
  ];
  for (const method of paymentMethods) {
    const existing = await db.paymentMethod.findFirst({
      where: { merchantId: null, code: method.code },
    });
    if (existing) {
      await db.paymentMethod.update({
        where: { id: existing.id },
        data: {
          name: method.name,
          type: method.type,
          sortOrder: method.sortOrder,
        },
      });
    } else {
      await db.paymentMethod.create({ data: method });
    }
  }

  console.log("Seeding demo users...");
  const admin = await ensureAuthUser({
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    name: "Admin Kasirium",
    username: "admin",
    isPlatformAdmin: true,
  });
  const cashier = await ensureAuthUser({
    email: CASHIER_EMAIL,
    password: CASHIER_PASSWORD,
    name: "Kasir Demo",
    username: "kasir",
  });

  console.log("Seeding demo merchant & outlet...");
  const merchant = await db.merchant.upsert({
    where: { slug: "demo-warung" },
    update: { name: "Demo Warung", ownerUserId: admin.id, status: "ACTIVE" },
    create: {
      name: "Demo Warung",
      slug: "demo-warung",
      ownerUserId: admin.id,
      address: "Jl. Demo No. 1",
      timezone: "Asia/Jakarta",
      currency: "IDR",
    },
  });

  const outlet = await db.outlet.upsert({
    where: { merchantId_code: { merchantId: merchant.id, code: "MAIN" } },
    update: { name: "Outlet Utama", isActive: true, isDefault: true },
    create: {
      merchantId: merchant.id,
      code: "MAIN",
      name: "Outlet Utama",
      address: "Jl. Demo No. 1",
      isDefault: true,
    },
  });

  const ownerRole = await db.role.findFirstOrThrow({
    where: { merchantId: null, code: "OWNER" },
  });
  const cashierRole = await db.role.findFirstOrThrow({
    where: { merchantId: null, code: "CASHIER" },
  });

  const ownerMember = await db.member.findFirst({
    where: { merchantId: merchant.id, userId: admin.id, outletId: null },
  });
  if (ownerMember) {
    await db.member.update({
      where: { id: ownerMember.id },
      data: { roleId: ownerRole.id, status: "ACTIVE", joinedAt: new Date() },
    });
  } else {
    await db.member.create({
      data: {
        merchantId: merchant.id,
        userId: admin.id,
        roleId: ownerRole.id,
        status: "ACTIVE",
        joinedAt: new Date(),
      },
    });
  }

  await db.member.upsert({
    where: {
      merchantId_userId_outletId: {
        merchantId: merchant.id,
        userId: cashier.id,
        outletId: outlet.id,
      },
    },
    update: { roleId: cashierRole.id, status: "ACTIVE" },
    create: {
      merchantId: merchant.id,
      userId: cashier.id,
      roleId: cashierRole.id,
      outletId: outlet.id,
      status: "ACTIVE",
      joinedAt: new Date(),
    },
  });

  console.log("Seeding demo subscription...");
  const freePlan = await db.plan.findUniqueOrThrow({ where: { code: "FREE" } });
  const existingSubscription = await db.subscription.findFirst({
    where: { merchantId: merchant.id, status: "ACTIVE" },
  });
  if (!existingSubscription) {
    const now = new Date();
    const end = new Date(now);
    end.setFullYear(end.getFullYear() + 1);
    await db.subscription.create({
      data: {
        merchantId: merchant.id,
        planId: freePlan.id,
        status: "ACTIVE",
        billingCycle: "MONTHLY",
        currentPeriodStart: now,
        currentPeriodEnd: end,
      },
    });
  }

  console.log("Seeding demo catalog...");
  const existingTax = await db.tax.findFirst({
    where: { merchantId: merchant.id, name: "PPN 11%" },
  });
  if (!existingTax) {
    await db.tax.create({
      data: {
        merchantId: merchant.id,
        name: "PPN 11%",
        rate: "11",
        isDefault: true,
      },
    });
  }

  const categoryFood = await db.category.upsert({
    where: { merchantId_name: { merchantId: merchant.id, name: "Makanan" } },
    update: { isActive: true },
    create: { merchantId: merchant.id, name: "Makanan" },
  });
  const categoryDrink = await db.category.upsert({
    where: { merchantId_name: { merchantId: merchant.id, name: "Minuman" } },
    update: { isActive: true },
    create: { merchantId: merchant.id, name: "Minuman" },
  });

  const productSeeds = [
    {
      sku: "SKU-001",
      name: "Nasi Goreng",
      categoryId: categoryFood.id,
      price: "25000",
      costPrice: "12000",
      stock: "50",
    },
    {
      sku: "SKU-002",
      name: "Kopi Gula Aren",
      categoryId: categoryDrink.id,
      price: "18000",
      costPrice: "8000",
      stock: "40",
    },
    {
      sku: "SKU-003",
      name: "Air Mineral",
      categoryId: categoryDrink.id,
      price: "5000",
      costPrice: "2500",
      stock: "100",
    },
  ];

  for (const productSeed of productSeeds) {
    const product = await db.product.upsert({
      where: {
        merchantId_sku: { merchantId: merchant.id, sku: productSeed.sku },
      },
      update: {
        name: productSeed.name,
        categoryId: productSeed.categoryId,
        price: productSeed.price,
        costPrice: productSeed.costPrice,
        isActive: true,
      },
      create: {
        merchantId: merchant.id,
        sku: productSeed.sku,
        name: productSeed.name,
        categoryId: productSeed.categoryId,
        price: productSeed.price,
        costPrice: productSeed.costPrice,
        unit: "pcs",
      },
    });

    await ensureOpeningStock({
      merchantId: merchant.id,
      outletId: outlet.id,
      productId: product.id,
      qty: productSeed.stock,
      createdByUserId: admin.id,
    });
  }

  console.log("Seed complete.");
  console.log(`Admin: ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);
  console.log(`Cashier: ${CASHIER_EMAIL} / ${CASHIER_PASSWORD}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
