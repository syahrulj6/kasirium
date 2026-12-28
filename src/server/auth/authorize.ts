import type { MembershipContext } from "~/server/auth/memberships";
import type { PermissionCode } from "~/server/auth/permissions";

export type PermissionScope = {
  merchantId: string;
  outletId?: string;
};

export function findMembershipForScope(
  memberships: MembershipContext[],
  scope: PermissionScope,
): MembershipContext | undefined {
  return memberships.find(
    (membership) =>
      membership.merchantId === scope.merchantId &&
      (scope.outletId === undefined ||
        membership.outletId === null ||
        membership.outletId === scope.outletId),
  );
}

export function hasPermission(
  membership: MembershipContext,
  permission: PermissionCode,
): boolean {
  return membership.permissions.includes(permission);
}
