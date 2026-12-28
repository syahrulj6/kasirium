import { describe, expect, it } from "vitest";

import {
  PERMISSION_CODES,
  SYSTEM_ROLES,
  isPermissionCode,
} from "~/server/auth/permissions";

describe("RBAC catalog", () => {
  it("has unique permission codes", () => {
    expect(new Set(PERMISSION_CODES).size).toBe(PERMISSION_CODES.length);
  });

  it("defines owner, manager, cashier, and staff roles", () => {
    expect(SYSTEM_ROLES.map((role) => role.code)).toEqual([
      "OWNER",
      "MANAGER",
      "CASHIER",
      "STAFF",
    ]);
  });

  it("gives owner all permissions", () => {
    const owner = SYSTEM_ROLES.find((role) => role.code === "OWNER");
    expect(owner?.permissions).toEqual(PERMISSION_CODES);
  });

  it("gives cashier sale.create but not report.view", () => {
    const cashier = SYSTEM_ROLES.find((role) => role.code === "CASHIER");
    expect(cashier?.permissions).toContain("sale.create");
    expect(cashier?.permissions).not.toContain("report.view");
  });

  it("gives staff catalog.write but not sale.create", () => {
    const staff = SYSTEM_ROLES.find((role) => role.code === "STAFF");
    expect(staff?.permissions).toContain("catalog.write");
    expect(staff?.permissions).not.toContain("sale.create");
  });

  it("validates permission codes", () => {
    expect(isPermissionCode("sale.create")).toBe(true);
    expect(isPermissionCode("sale.delete")).toBe(false);
  });
});
