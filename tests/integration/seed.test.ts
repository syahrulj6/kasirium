import "dotenv/config";

import { describe, expect, it } from "vitest";

import { auth } from "~/server/auth/auth";
import { PERMISSION_CODES } from "~/server/auth/permissions";
import { db } from "~/server/db";

describe("phase 1 seed", () => {
  it("seeds RBAC catalog, plans, merchant, and owner membership", async () => {
    const [permissionCount, plans, merchant, admin] = await Promise.all([
      db.permission.count(),
      db.plan.findMany({ include: { planFeatures: true } }),
      db.merchant.findUnique({
        where: { slug: "demo-warung" },
        include: {
          outlets: true,
          members: { include: { role: true } },
        },
      }),
      db.user.findUnique({ where: { email: "admin@local.test" } }),
    ]);

    expect(permissionCount).toBeGreaterThanOrEqual(PERMISSION_CODES.length);
    expect(plans.map((plan) => plan.code).sort()).toEqual([
      "FREE",
      "GROWTH",
      "PRO",
    ]);
    expect(plans.every((plan) => plan.planFeatures.length > 0)).toBe(true);

    expect(merchant?.name).toBe("Demo Warung");
    expect(merchant?.outlets.some((outlet) => outlet.isDefault)).toBe(true);
    expect(
      merchant?.members.some(
        (member) => member.userId === admin?.id && member.role.code === "OWNER",
      ),
    ).toBe(true);

    expect(admin?.emailVerified).toBe(true);
    expect(admin?.isActive).toBe(true);
  });

  it("keeps seeded stock balances reconciled with stock movements", async () => {
    const merchant = await db.merchant.findUniqueOrThrow({
      where: { slug: "demo-warung" },
    });
    const products = await db.product.findMany({
      where: { merchantId: merchant.id },
      include: { stockBalances: true, stockMovements: true },
    });

    expect(products.length).toBeGreaterThan(0);

    for (const product of products) {
      expect(
        product.stockMovements.some(
          (movement) =>
            movement.type === "OPENING" && movement.referenceType === "SEED",
        ),
      ).toBe(true);

      for (const balance of product.stockBalances) {
        const movementTotal = product.stockMovements
          .filter((movement) => movement.outletId === balance.outletId)
          .reduce((sum, movement) => sum + Number(movement.qty), 0);

        expect(movementTotal).toBeCloseTo(Number(balance.qtyOnHand), 3);
      }
    }
  });

  it("allows seeded admin to authenticate via Better Auth", async () => {
    const result = await auth.api.signInEmail({
      body: {
        email: "admin@local.test",
        password: "password123",
      },
    });

    expect(result.user.email).toBe("admin@local.test");

    await db.session.deleteMany({ where: { userId: result.user.id } });
  });
});
