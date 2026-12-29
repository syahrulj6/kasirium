import type { MembershipContext } from "~/server/auth/memberships";
import type { PermissionCode } from "~/server/auth/permissions";

export type PermissionScope = {
  merchantId: string;
  outletId?: string;
};

export function findMembershipsForScope(
  memberships: MembershipContext[],
  scope: PermissionScope,
): MembershipContext[] {
  return memberships.filter(
    (membership) =>
      membership.merchantId === scope.merchantId &&
      (scope.outletId === undefined ||
        membership.outletId === null ||
        membership.outletId === scope.outletId),
  );
}

export function findMembershipForScope(
  memberships: MembershipContext[],
  scope: PermissionScope,
): MembershipContext | undefined {
  const candidates = findMembershipsForScope(memberships, scope);
  if (candidates.length === 0) return undefined;

  if (scope.outletId !== undefined) {
    const exact = candidates.find(
      (membership) => membership.outletId === scope.outletId,
    );
    if (exact) return exact;
  }

  return candidates[0];
}

export function hasPermission(
  membership: MembershipContext,
  permission: PermissionCode,
): boolean {
  return membership.permissions.includes(permission);
}

export function getAccessibleOutletIds(
  memberships: MembershipContext[],
  merchantId: string,
): string[] | null {
  const merchantMemberships = memberships.filter(
    (membership) => membership.merchantId === merchantId,
  );

  if (merchantMemberships.some((membership) => membership.outletId === null)) {
    return null;
  }

  return [
    ...new Set(
      merchantMemberships
        .map((membership) => membership.outletId)
        .filter((outletId): outletId is string => outletId !== null),
    ),
  ];
}

export function findMembershipForPermission(
  memberships: MembershipContext[],
  scope: PermissionScope,
  permission: PermissionCode,
): MembershipContext | undefined {
  const candidates = findMembershipsForScope(memberships, scope).filter(
    (membership) => hasPermission(membership, permission),
  );
  if (candidates.length === 0) return undefined;

  if (scope.outletId !== undefined) {
    const exact = candidates.find(
      (membership) => membership.outletId === scope.outletId,
    );
    if (exact) return exact;
  }

  return candidates[0];
}
