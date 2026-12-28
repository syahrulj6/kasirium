import { describe, expect, it } from "vitest";

import { findMembershipForScope, hasPermission } from "~/server/auth/authorize";
import type { MembershipContext } from "~/server/trpc/context";

const memberships: MembershipContext[] = [
  {
    memberId: "m-owner",
    merchantId: "merchant-1",
    merchantName: "Demo Warung",
    merchantSlug: "demo-warung",
    outletId: null,
    outletName: null,
    roleCode: "OWNER",
    roleName: "Owner",
    permissions: ["sale.create", "report.view"],
  },
  {
    memberId: "m-cashier",
    merchantId: "merchant-1",
    merchantName: "Demo Warung",
    merchantSlug: "demo-warung",
    outletId: "outlet-1",
    outletName: "Outlet Utama",
    roleCode: "CASHIER",
    roleName: "Cashier",
    permissions: ["sale.create"],
  },
];

describe("authorization helpers", () => {
  it("finds owner-level membership without outlet scope", () => {
    const membership = findMembershipForScope(memberships, {
      merchantId: "merchant-1",
    });
    expect(membership?.memberId).toBe("m-owner");
  });

  it("finds outlet-scoped membership when outlet matches", () => {
    const membership = findMembershipForScope(memberships, {
      merchantId: "merchant-1",
      outletId: "outlet-1",
    });
    expect(membership?.memberId).toBe("m-owner");
  });

  it("rejects cashier for another outlet", () => {
    const outletOnlyMemberships = memberships.filter(
      (membership) => membership.memberId === "m-cashier",
    );
    const membership = findMembershipForScope(outletOnlyMemberships, {
      merchantId: "merchant-1",
      outletId: "outlet-2",
    });
    expect(membership).toBeUndefined();
  });

  it("checks permissions on a membership", () => {
    const cashier = memberships[1];
    expect(cashier).toBeDefined();
    if (!cashier) return;
    expect(hasPermission(cashier, "sale.create")).toBe(true);
    expect(hasPermission(cashier, "report.view")).toBe(false);
  });
});
