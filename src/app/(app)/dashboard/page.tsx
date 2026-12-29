"use client";

import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  Package,
  Receipt,
  ShoppingCart,
  Users,
} from "lucide-react";

import { PageHeader } from "~/components/app/page-header";
import { StatCard } from "~/components/app/stat-card";
import { StatusBadge } from "~/components/app/status-badge";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function DashboardPage() {
  const { me, membership, merchantId, outletId, activeOutlet, can } =
    useActiveMerchant();

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const summary = api.reporting.summary.useQuery(
    {
      merchantId: merchantId ?? "",
      outletId: outletId ?? undefined,
      dateFrom: startOfDay.toISOString(),
    },
    { enabled: Boolean(merchantId) && can("report.view") },
  );
  const currentShift = api.shift.current.useQuery(
    { merchantId: merchantId ?? "", outletId: outletId ?? undefined },
    { enabled: Boolean(merchantId && outletId) },
  );

  if (me.isLoading) {
    return <div className="h-32 animate-pulse rounded-xl bg-muted" />;
  }

  if (me.error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          Gagal memuat data: {me.error.message}
        </AlertDescription>
      </Alert>
    );
  }

  const mergedMerchants = (me.data?.memberships ?? []).reduce<
    Array<{
      merchantId: string;
      merchantName: string;
      roleName: string;
      permissions: number;
    }>
  >((acc, item) => {
    const existing = acc.find((entry) => entry.merchantId === item.merchantId);
    if (existing) {
      existing.permissions += item.permissions.length;
      return acc;
    }
    acc.push({
      merchantId: item.merchantId,
      merchantName: item.merchantName,
      roleName: item.roleName,
      permissions: item.permissions.length,
    });
    return acc;
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Halo, ${me.data?.user.name ?? "Pengguna"}`}
        description={
          membership
            ? `${membership.merchantName} · ${membership.outletName ?? "Semua outlet"}`
            : "Anda belum terhubung ke merchant."
        }
        actions={
          merchantId && outletId && can("sale.create") ? (
            <Button asChild>
              <Link href={`/pos/${outletId}`}>
                <ShoppingCart className="size-4" />
                Buka Kasir
              </Link>
            </Button>
          ) : merchantId ? null : (
            <Button asChild>
              <Link href="/onboarding">
                Mulai Onboarding
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          )
        }
      />

      {!merchantId ? (
        <Card>
          <CardHeader>
            <CardTitle>Belum ada merchant</CardTitle>
            <CardDescription>
              Buat merchant dan outlet pertama untuk mulai menggunakan Kasirium.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {mergedMerchants.length === 0 && (
              <Button asChild>
                <Link href="/onboarding">Buat Merchant</Link>
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Omzet hari ini"
              value={formatRupiah(Number(summary.data?.netRevenue ?? 0))}
              hint={
                summary.data
                  ? `${summary.data.transactionCount} transaksi`
                  : "Hanya untuk pengguna dengan akses laporan"
              }
            />
            <StatCard
              label="Rata-rata transaksi"
              value={formatRupiah(
                Number(summary.data?.averageTransaction ?? 0),
              )}
              hint={`Refund ${formatRupiah(Number(summary.data?.refundTotal ?? 0))}`}
            />
            <StatCard
              label="Shift"
              value={
                currentShift.data ? (
                  <span className="text-base">Sedang aktif</span>
                ) : (
                  <span className="text-base text-muted-foreground">
                    Tidak ada
                  </span>
                )
              }
              hint={
                currentShift.data
                  ? `Modal ${formatRupiah(Number(currentShift.data.openingCash))}`
                  : "Buka shift di menu Shift"
              }
            />
            <StatCard
              label="Outlet aktif"
              value={activeOutlet?.name ?? "-"}
              hint={membership ? `Role ${membership.roleName}` : undefined}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Akses Cepat</CardTitle>
                <CardDescription>
                  Menu yang paling sering dipakai.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2">
                {outletId && can("sale.create") && (
                  <Button asChild variant="outline" className="justify-start">
                    <Link href={`/pos/${outletId}`}>
                      <ShoppingCart className="size-4" />
                      Kasir
                    </Link>
                  </Button>
                )}
                <Button asChild variant="outline" className="justify-start">
                  <Link href="/dashboard/shifts">
                    <ClipboardList className="size-4" />
                    Shift
                  </Link>
                </Button>
                <Button asChild variant="outline" className="justify-start">
                  <Link href="/dashboard/sales">
                    <Receipt className="size-4" />
                    Penjualan
                  </Link>
                </Button>
                {can("catalog.write") && (
                  <Button asChild variant="outline" className="justify-start">
                    <Link href="/dashboard/catalog/products">
                      <Package className="size-4" />
                      Produk
                    </Link>
                  </Button>
                )}
                {can("customer.manage") && (
                  <Button asChild variant="outline" className="justify-start">
                    <Link href="/dashboard/customers">
                      <Users className="size-4" />
                      Pelanggan
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Membership & Akses</CardTitle>
                <CardDescription>
                  Merchant yang dapat Anda akses.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {mergedMerchants.map((entry) => (
                  <div
                    key={entry.merchantId}
                    className="flex items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">{entry.merchantName}</p>
                      <p className="text-xs text-muted-foreground">
                        {entry.roleName}
                      </p>
                    </div>
                    <StatusBadge status="ACTIVE" />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
