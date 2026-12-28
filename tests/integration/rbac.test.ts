import "dotenv/config";

import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";

import { loadMembershipsForUser } from "~/server/auth/memberships";
import { db } from "~/server/db";
import { appRouter } from "~/server/trpc/root";
import type { TRPCContext } from "~/server/trpc/context";

async function buildCallerContext(email: string) {
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const memberships = await loadMembershipsForUser(user.id);
  const now = new Date();
  const session = {
    session: {
      id: "test-session",
      token: "test-token",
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

describe("RBAC tRPC procedures", () => {
  it("allows owner to view reports and denies cashier", async () => {
    const merchant = await db.merchant.findUniqueOrThrow({
      where: { slug: "demo-warung" },
    });

    const ownerCaller = appRouter.createCaller(
      await buildCallerContext("admin@local.test"),
    );
    const cashierCaller = appRouter.createCaller(
      await buildCallerContext("cashier@local.test"),
    );

    await expect(
      ownerCaller.rbac.canViewReports({ merchantId: merchant.id }),
    ).resolves.toMatchObject({ allowed: true, roleCode: "OWNER" });

    await expect(
      cashierCaller.rbac.canViewReports({ merchantId: merchant.id }),
    ).rejects.toBeInstanceOf(TRPCError);

    await expect(
      cashierCaller.rbac.canCreateSale({ merchantId: merchant.id }),
    ).resolves.toMatchObject({ allowed: true, roleCode: "CASHIER" });
  });

  it("rejects users with no membership in the merchant", async () => {
    const caller = appRouter.createCaller(
      await buildCallerContext("admin@local.test"),
    );
    await expect(
      caller.rbac.canViewReports({
        merchantId: "00000000-0000-0000-0000-000000000000",
      }),
    ).rejects.toBeInstanceOf(TRPCError);
  });
});
