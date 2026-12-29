import "dotenv/config";

import { beforeEach, describe, expect, it } from "vitest";

import { loadMembershipsForUser } from "~/server/auth/memberships";
import { db } from "~/server/db";
import { appRouter } from "~/server/trpc/root";
import type { TRPCContext } from "~/server/trpc/context";

async function buildCallerContext(userId: string) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const memberships = await loadMembershipsForUser(user.id);
  const now = new Date();
  const session = {
    session: {
      id: `test-session-${user.id}`,
      token: `test-token-${user.id}`,
      userId: user.id,
      expiresAt: new Date(now.getTime() + 60_000),
      createdAt: now,
      updatedAt: now,
      ipAddress: null,
      userAgent: null,
    },
    user,
  };

  return {
    db,
    headers: new Headers(),
    session,
    user,
    memberships,
  } as unknown as TRPCContext;
}

async function createTestUser(prefix: string) {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return db.user.create({
    data: {
      name: `Test ${prefix}`,
      email: `${prefix}-${suffix}@local.test`,
      emailVerified: true,
      isActive: true,
    },
  });
}

describe("phase 2 merchant/catalog/inventory/staff", () => {
  let ownerId!: string;
  let merchantId!: string;
  let outletId!: string;

  beforeEach(async () => {
    if (merchantId) return;
    const admin = await db.user.findUniqueOrThrow({
      where: { email: "admin@local.test" },
    });
    ownerId = admin.id;
    const caller = appRouter.createCaller(await buildCallerContext(admin.id));
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const result = await caller.merchant.onboarding({
      name: `Test Merchant ${suffix}`,
      timezone: "Asia/Jakarta",
      requireShift: true,
      outletName: "Outlet Utama",
      outletCode: "MAIN",
    });
    merchantId = result.merchantId;
    outletId = result.outletId;
  });

  it("creates merchant, outlet, owner membership, and free subscription", async () => {
    const merchant = await db.merchant.findUniqueOrThrow({
      where: { id: merchantId },
      include: {
        outlets: true,
        members: { include: { role: true } },
        subscriptions: true,
      },
    });

    expect(merchant.ownerUserId).toBe(ownerId);
    expect(merchant.outlets.some((outlet) => outlet.isDefault)).toBe(true);
    expect(
      merchant.members.some(
        (member) => member.userId === ownerId && member.role.code === "OWNER",
      ),
    ).toBe(true);
    expect(merchant.subscriptions.length).toBeGreaterThan(0);
  });

  it("creates stock balances and reconciles adjustments with the ledger", async () => {
    const caller = appRouter.createCaller(await buildCallerContext(ownerId));
    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const product = await caller.catalog.createProduct({
      merchantId,
      name: `Produk Test ${suffix}`,
      sku: `SKU-${suffix}`,
      price: "10000",
      costPrice: "5000",
      unit: "pcs",
      minStock: "2",
      trackStock: true,
      isSellable: true,
      isActive: true,
      initialStock: "10",
      initialOutletId: outletId,
    });

    const balanceBefore = await db.stockBalance.findUniqueOrThrow({
      where: {
        outletId_productId: { outletId, productId: product.id },
      },
    });
    expect(balanceBefore.qtyOnHand.toString()).toBe("10");

    const adjustIn = await caller.inventory.adjust({
      merchantId,
      outletId,
      productId: product.id,
      type: "ADJUSTMENT_IN",
      qty: "5",
      reason: "Restock test",
    });
    expect(adjustIn.qtyAfter).toBe("15");

    const adjustOut = await caller.inventory.adjust({
      merchantId,
      outletId,
      productId: product.id,
      type: "ADJUSTMENT_OUT",
      qty: "7",
      reason: "Barang rusak",
    });
    expect(adjustOut.qtyAfter).toBe("8");

    await expect(
      caller.inventory.adjust({
        merchantId,
        outletId,
        productId: product.id,
        type: "ADJUSTMENT_OUT",
        qty: "100",
        reason: "Melebihi stok",
      }),
    ).rejects.toThrow();

    const balanceAfter = await db.stockBalance.findUniqueOrThrow({
      where: {
        outletId_productId: { outletId, productId: product.id },
      },
    });
    expect(balanceAfter.qtyOnHand.toString()).toBe("8");

    const movements = await db.stockMovement.findMany({
      where: { outletId, productId: product.id },
    });
    const movementTotal = movements.reduce(
      (sum, movement) => sum + Number(movement.qty),
      0,
    );
    expect(movementTotal).toBe(8);
  });

  it("invites and accepts staff, then protects the last owner", async () => {
    const ownerCaller = appRouter.createCaller(
      await buildCallerContext(ownerId),
    );
    const roles = await ownerCaller.staff.listRoles({ merchantId });
    const cashierRole = roles.find((role) => role.code === "CASHIER");
    expect(cashierRole).toBeDefined();
    if (!cashierRole) return;

    const invitee = await createTestUser("invitee");
    const invite = await ownerCaller.staff.invite({
      merchantId,
      email: invitee.email,
      roleId: cashierRole.id,
      outletId,
    });
    expect(invite.inviteUrl).toContain("token=");

    const token = new URL(invite.inviteUrl ?? "").searchParams.get("token");
    expect(token).toBeTruthy();

    const inviteeCaller = appRouter.createCaller(
      await buildCallerContext(invitee.id),
    );
    const accepted = await inviteeCaller.staff.acceptInvitation({
      token: token ?? "",
    });
    expect(accepted.merchantId).toBe(merchantId);

    const member = await db.member.findFirstOrThrow({
      where: { merchantId, userId: invitee.id },
      include: { role: true },
    });
    expect(member.role.code).toBe("CASHIER");

    const ownerMember = await db.member.findFirstOrThrow({
      where: { merchantId, userId: ownerId },
    });
    await expect(
      ownerCaller.staff.removeMember({
        merchantId,
        memberId: ownerMember.id,
      }),
    ).rejects.toThrow();
  });
});
