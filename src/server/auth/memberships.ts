import { db } from "~/server/db";

export type MembershipContext = {
  memberId: string;
  merchantId: string;
  merchantName: string;
  merchantSlug: string;
  outletId: string | null;
  outletName: string | null;
  roleCode: string;
  roleName: string;
  permissions: string[];
  maxDiscountPercent: string | null;
};

export async function loadMembershipsForUser(
  userId: string,
): Promise<MembershipContext[]> {
  const members = await db.member.findMany({
    where: {
      userId,
      status: "ACTIVE",
      merchant: {
        status: "ACTIVE",
        deletedAt: null,
      },
    },
    include: {
      merchant: {
        select: { id: true, name: true, slug: true },
      },
      outlet: {
        select: { id: true, name: true },
      },
      role: {
        select: {
          code: true,
          name: true,
          rolePermissions: {
            select: {
              permission: { select: { code: true } },
            },
          },
        },
      },
    },
  });

  return members.map((member) => ({
    memberId: member.id,
    merchantId: member.merchantId,
    merchantName: member.merchant.name,
    merchantSlug: member.merchant.slug,
    outletId: member.outletId,
    outletName: member.outlet?.name ?? null,
    roleCode: member.role.code,
    roleName: member.role.name,
    permissions: member.role.rolePermissions.map((rp) => rp.permission.code),
    maxDiscountPercent: member.maxDiscountPercent?.toString() ?? null,
  }));
}
