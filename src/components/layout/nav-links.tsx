"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentType } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  CreditCard,
  History,
  LayoutDashboard,
  Landmark,
  Package,
  Receipt,
  ScrollText,
  Settings,
  Shield,
  ShoppingCart,
  Store,
  Tags,
  Truck,
  Users,
  Wallet,
} from "lucide-react";

import { cn } from "~/lib/utils";

export type NavPermission = string | undefined;

export type NavItem = {
  href: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  permission?: string;
  adminOnly?: boolean;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Utama",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      {
        href: "/pos",
        label: "Kasir",
        icon: ShoppingCart,
        permission: "sale.create",
      },
    ],
  },
  {
    label: "Operasional",
    items: [
      { href: "/dashboard/shifts", label: "Shift", icon: ClipboardList },
      { href: "/dashboard/sales", label: "Penjualan", icon: Receipt },
      {
        href: "/dashboard/debts",
        label: "Piutang",
        icon: CreditCard,
        permission: "debt.manage",
      },
    ],
  },
  {
    label: "Katalog",
    items: [
      {
        href: "/dashboard/catalog/products",
        label: "Produk",
        icon: Package,
        permission: "catalog.read",
      },
      {
        href: "/dashboard/catalog/categories",
        label: "Kategori & Pajak",
        icon: Tags,
        permission: "catalog.read",
      },
      {
        href: "/dashboard/inventory",
        label: "Inventori",
        icon: Boxes,
        permission: "catalog.read",
      },
      {
        href: "/dashboard/inventory/opname",
        label: "Stok Opname",
        icon: ClipboardCheck,
        permission: "inventory.adjust",
      },
      {
        href: "/dashboard/transfers",
        label: "Transfer Stok",
        icon: ArrowLeftRight,
        permission: "inventory.adjust",
      },
      {
        href: "/dashboard/purchases",
        label: "Pembelian",
        icon: Truck,
        permission: "inventory.purchase",
      },
    ],
  },
  {
    label: "Relasi",
    items: [
      {
        href: "/dashboard/customers",
        label: "Pelanggan",
        icon: Users,
        permission: "customer.manage",
      },
    ],
  },
  {
    label: "Manajemen",
    items: [
      {
        href: "/dashboard/outlets",
        label: "Outlet",
        icon: Store,
      },
      {
        href: "/dashboard/staff",
        label: "Staf",
        icon: Shield,
        permission: "member.manage",
      },
      {
        href: "/dashboard/reports",
        label: "Laporan",
        icon: BarChart3,
        permission: "report.view",
      },
      {
        href: "/dashboard/activity",
        label: "Aktivitas",
        icon: History,
      },
      {
        href: "/dashboard/audit",
        label: "Audit Log",
        icon: ScrollText,
        permission: "merchant.manage",
      },
      {
        href: "/dashboard/billing",
        label: "Billing",
        icon: Landmark,
        permission: "billing.view",
      },
      {
        href: "/dashboard/admin/billing",
        label: "Admin Billing",
        icon: CreditCard,
        adminOnly: true,
      },
      {
        href: "/dashboard/settings",
        label: "Pengaturan",
        icon: Settings,
      },
    ],
  },
  {
    label: "Akun",
    items: [
      { href: "/dashboard/account/security", label: "Keamanan", icon: Wallet },
    ],
  },
];

export function NavLinks({
  can,
  posHref,
  isPlatformAdmin = false,
  onNavigate,
}: {
  can: (permission: string) => boolean;
  posHref?: string;
  isPlatformAdmin?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <nav className="space-y-5">
      {NAV_GROUPS.map((group) => {
        const items = group.items.filter((item) => {
          if (item.adminOnly) return isPlatformAdmin;
          if (!item.permission) return true;
          if (item.href === "/pos") return true;
          return can(item.permission);
        });
        if (items.length === 0) return null;

        return (
          <div key={group.label}>
            <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const href =
                  item.href === "/pos" && posHref ? posHref : item.href;
                const active =
                  href === "/dashboard"
                    ? pathname === "/dashboard"
                    : pathname === href || pathname.startsWith(`${href}/`);
                return (
                  <Link
                    key={item.href}
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                      active
                        ? "bg-sidebar-primary/10 text-sidebar-primary"
                        : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}
