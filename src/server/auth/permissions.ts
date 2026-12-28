export const PERMISSIONS = [
  {
    code: "merchant.manage",
    module: "merchant",
    description: "Manage merchant settings",
  },
  { code: "outlet.manage", module: "outlet", description: "Manage outlets" },
  {
    code: "member.manage",
    module: "staff",
    description: "Invite and manage members",
  },
  {
    code: "role.manage",
    module: "staff",
    description: "Manage roles and permissions",
  },
  { code: "catalog.read", module: "catalog", description: "View catalog" },
  {
    code: "catalog.write",
    module: "catalog",
    description: "Create and update products",
  },
  {
    code: "category.write",
    module: "catalog",
    description: "Create and update categories",
  },
  {
    code: "inventory.adjust",
    module: "inventory",
    description: "Adjust stock",
  },
  {
    code: "inventory.purchase",
    module: "inventory",
    description: "Manage purchases",
  },
  { code: "sale.create", module: "sales", description: "Create sales" },
  { code: "sale.discount", module: "sales", description: "Apply discounts" },
  { code: "sale.void", module: "sales", description: "Void sales" },
  { code: "sale.refund", module: "sales", description: "Refund sales" },
  { code: "shift.open", module: "shift", description: "Open a shift" },
  { code: "shift.close", module: "shift", description: "Close own shift" },
  { code: "shift.view_all", module: "shift", description: "View all shifts" },
  {
    code: "customer.manage",
    module: "customer",
    description: "Manage customers",
  },
  {
    code: "debt.manage",
    module: "debt",
    description: "Manage debts and payments",
  },
  { code: "report.view", module: "reporting", description: "View reports" },
  { code: "report.export", module: "reporting", description: "Export reports" },
  { code: "billing.view", module: "billing", description: "View billing" },
  {
    code: "billing.manage",
    module: "billing",
    description: "Manage billing and subscription",
  },
] as const;

export type PermissionCode = (typeof PERMISSIONS)[number]["code"];

export const PERMISSION_CODES = PERMISSIONS.map((p) => p.code);

const ALL_PERMISSIONS = PERMISSION_CODES;

export const SYSTEM_ROLES = [
  {
    code: "OWNER",
    name: "Owner",
    permissions: ALL_PERMISSIONS,
  },
  {
    code: "MANAGER",
    name: "Manager",
    permissions: [
      "outlet.manage",
      "member.manage",
      "catalog.read",
      "catalog.write",
      "category.write",
      "inventory.adjust",
      "inventory.purchase",
      "sale.create",
      "sale.discount",
      "sale.void",
      "sale.refund",
      "shift.open",
      "shift.close",
      "shift.view_all",
      "customer.manage",
      "debt.manage",
      "report.view",
      "report.export",
    ],
  },
  {
    code: "CASHIER",
    name: "Cashier",
    permissions: [
      "catalog.read",
      "sale.create",
      "sale.discount",
      "shift.open",
      "shift.close",
      "customer.manage",
      "debt.manage",
    ],
  },
  {
    code: "STAFF",
    name: "Staff",
    permissions: [
      "catalog.read",
      "catalog.write",
      "category.write",
      "inventory.adjust",
      "inventory.purchase",
      "customer.manage",
    ],
  },
] as const;

export function isPermissionCode(value: string): value is PermissionCode {
  return (PERMISSION_CODES as string[]).includes(value);
}
