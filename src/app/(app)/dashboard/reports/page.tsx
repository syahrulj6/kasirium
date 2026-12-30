"use client";

import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatCard } from "~/components/app/stat-card";
import { Alert, AlertDescription } from "~/components/ui/alert";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

function toDateInput(date: Date) {
  return date.toISOString().slice(0, 10);
}

export default function ReportsPage() {
  const { merchantId, can } = useActiveMerchant();
  const today = new Date();
  const weekAgo = new Date(today);
  weekAgo.setDate(today.getDate() - 6);

  const [dateFrom, setDateFrom] = useState(toDateInput(weekAgo));
  const [dateTo, setDateTo] = useState(toDateInput(today));
  const [outletId, setOutletId] = useState("");

  const enabled = Boolean(merchantId) && can("report.view");
  const utils = api.useUtils();

  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled },
  );
  const billing = api.billing.getSubscription.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled },
  );
  const advancedAllowed = Boolean(
    billing.data?.plan.features.some(
      (feature) => feature.code === "report_advanced" && feature.enabled,
    ),
  );
  const exportAllowed = Boolean(
    billing.data?.plan.features.some(
      (feature) => feature.code === "report_export" && feature.enabled,
    ),
  );
  const advancedEnabled = enabled && advancedAllowed;

  const input = {
    merchantId: merchantId ?? "",
    outletId: outletId || undefined,
    dateFrom: new Date(`${dateFrom}T00:00:00`).toISOString(),
    dateTo: new Date(`${dateTo}T23:59:59`).toISOString(),
  };

  const summary = api.reporting.summary.useQuery(input, { enabled });
  const byPayment = api.reporting.byPaymentMethod.useQuery(input, {
    enabled: advancedEnabled,
  });
  const byProduct = api.reporting.byProduct.useQuery(input, {
    enabled: advancedEnabled,
  });
  const byCashier = api.reporting.byCashier.useQuery(input, {
    enabled: advancedEnabled,
  });
  const profit = api.reporting.profit.useQuery(input, {
    enabled: advancedEnabled,
  });
  const stockValuation = api.reporting.stockValuation.useQuery(input, {
    enabled: advancedEnabled,
  });
  const debtAging = api.reporting.debtAging.useQuery(input, {
    enabled: advancedEnabled,
  });

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }
  if (!can("report.view")) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Anda tidak memiliki izin melihat laporan.
      </div>
    );
  }

  const handleExport = async (
    type:
      | "sales"
      | "products"
      | "payments"
      | "inventory"
      | "profit"
      | "stock_valuation"
      | "debt_aging",
  ) => {
    try {
      const result = await utils.reporting.exportCsv.fetch({ ...input, type });
      const blob = new Blob([result.content], {
        type: "text/csv;charset=utf-8;",
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("File CSV diunduh");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Gagal export laporan",
      );
    }
  };

  const applyPreset = (days: number | "today") => {
    const end = new Date();
    const start = new Date();
    if (days === "today") {
      start.setHours(0, 0, 0, 0);
    } else {
      start.setDate(end.getDate() - (days - 1));
    }
    setDateFrom(toDateInput(start));
    setDateTo(toDateInput(end));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan"
        description="Ringkasan penjualan, metode bayar, produk, dan kasir."
      />

      <Card className="py-4">
        <CardContent className="flex flex-wrap items-end gap-3 px-4">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => applyPreset("today")}
            >
              Hari ini
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPreset(7)}>
              7 hari
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPreset(30)}>
              30 hari
            </Button>
          </div>
          <FormField label="Dari tanggal" htmlFor="report-from">
            <Input
              id="report-from"
              type="date"
              value={dateFrom}
              onChange={(event) => setDateFrom(event.target.value)}
            />
          </FormField>
          <FormField label="Sampai tanggal" htmlFor="report-to">
            <Input
              id="report-to"
              type="date"
              value={dateTo}
              onChange={(event) => setDateTo(event.target.value)}
            />
          </FormField>
          <FormField label="Outlet" htmlFor="report-outlet">
            <select
              id="report-outlet"
              className={`${selectClassName} w-auto`}
              value={outletId}
              onChange={(event) => setOutletId(event.target.value)}
            >
              <option value="">Semua outlet</option>
              {outlets.data?.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          </FormField>
        </CardContent>
      </Card>

      <Card className="py-4">
        <CardContent className="flex flex-wrap items-center gap-2 px-4">
          <span className="mr-1 text-sm font-medium">Export CSV:</span>
          {exportAllowed ? (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleExport("sales")}
              >
                <Download className="size-4" />
                Penjualan
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleExport("products")}
              >
                <Download className="size-4" />
                Produk
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleExport("payments")}
              >
                <Download className="size-4" />
                Metode Bayar
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleExport("inventory")}
              >
                <Download className="size-4" />
                Inventori
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleExport("profit")}
              >
                <Download className="size-4" />
                Laba Kotor
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleExport("stock_valuation")}
              >
                <Download className="size-4" />
                Valuasi Stok
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void handleExport("debt_aging")}
              >
                <Download className="size-4" />
                Aging Piutang
              </Button>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">
              Export tersedia di plan Growth ke atas.{" "}
              <Link href="/dashboard/billing" className="underline">
                Lihat plan
              </Link>
            </span>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Omzet bersih"
          value={formatRupiah(Number(summary.data?.netRevenue ?? 0))}
          hint={`Bruto ${formatRupiah(Number(summary.data?.grossTotal ?? 0))}`}
        />
        <StatCard
          label="Transaksi"
          value={summary.data?.transactionCount ?? 0}
        />
        <StatCard
          label="Rata-rata transaksi"
          value={formatRupiah(Number(summary.data?.averageTransaction ?? 0))}
        />
        <StatCard
          label="Total refund"
          value={formatRupiah(Number(summary.data?.refundTotal ?? 0))}
          hint={`${summary.data?.refundCount ?? 0} refund`}
        />
      </div>

      {!advancedAllowed ? (
        <Alert variant="info">
          <AlertDescription>
            Laporan detail per metode bayar, kasir, dan produk tersedia di plan
            Growth ke atas.{" "}
            <Link href="/dashboard/billing" className="font-medium underline">
              Upgrade plan
            </Link>
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Laba kotor"
              value={formatRupiah(Number(profit.data?.grossProfit ?? 0))}
              hint={`Margin ${profit.data?.marginPercent ?? "0"}%`}
            />
            <StatCard
              label="HPP (COGS)"
              value={formatRupiah(Number(profit.data?.cogs ?? 0))}
              hint={`Omzet bersih ${formatRupiah(Number(profit.data?.netRevenue ?? 0))}`}
            />
            <StatCard
              label="Nilai persediaan"
              value={formatRupiah(Number(stockValuation.data?.totalValue ?? 0))}
              hint={`${stockValuation.data?.totalItems ?? 0} baris stok`}
            />
            <StatCard
              label="Total piutang"
              value={formatRupiah(
                Number(debtAging.data?.totalOutstanding ?? 0),
              )}
              hint={`${debtAging.data?.items.length ?? 0} piutang aktif`}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base">Aging Piutang</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 px-4">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {debtAging.data?.buckets.map((bucket) => (
                    <div key={bucket.label} className="rounded-lg border p-3">
                      <p className="text-xs text-muted-foreground">
                        {bucket.label} hari
                      </p>
                      <p className="text-sm font-semibold tabular-nums">
                        {formatRupiah(Number(bucket.total))}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {bucket.count} piutang
                      </p>
                    </div>
                  ))}
                </div>
                <DataTable
                  loading={debtAging.isLoading}
                  rows={debtAging.data?.items.slice(0, 10)}
                  rowKey={(row) => row.debtId}
                  empty="Tidak ada piutang aktif."
                  columns={[
                    {
                      key: "customer",
                      header: "Pelanggan",
                      cell: (row) => row.customerName,
                    },
                    {
                      key: "receipt",
                      header: "Struk",
                      cell: (row) => (
                        <span className="font-mono text-xs">
                          {row.receiptNo}
                        </span>
                      ),
                    },
                    {
                      key: "bucket",
                      header: "Bucket",
                      cell: (row) => `${row.bucket} hari`,
                    },
                    {
                      key: "remaining",
                      header: "Sisa",
                      className: "text-right",
                      cell: (row) => (
                        <span className="tabular-nums">
                          {formatRupiah(Number(row.remainingAmount))}
                        </span>
                      ),
                    },
                  ]}
                />
              </CardContent>
            </Card>

            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base">Valuasi Stok</CardTitle>
              </CardHeader>
              <CardContent className="px-4">
                <DataTable
                  loading={stockValuation.isLoading}
                  rows={stockValuation.data?.items.slice(0, 10)}
                  rowKey={(row) => `${row.outletId}-${row.productId}`}
                  empty="Belum ada stok."
                  columns={[
                    {
                      key: "product",
                      header: "Produk",
                      cell: (row) => (
                        <div>
                          <p>{row.productName}</p>
                          <p className="text-xs text-muted-foreground">
                            {row.outletCode} · {row.qtyOnHand} {row.unit}
                          </p>
                        </div>
                      ),
                    },
                    {
                      key: "value",
                      header: "Nilai",
                      className: "text-right",
                      cell: (row) => (
                        <span className="font-medium tabular-nums">
                          {formatRupiah(Number(row.value))}
                        </span>
                      ),
                    },
                  ]}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base">Per Metode Bayar</CardTitle>
              </CardHeader>
              <CardContent className="px-4">
                <DataTable
                  loading={byPayment.isLoading}
                  rows={byPayment.data}
                  rowKey={(row) => row.code}
                  empty="Belum ada pembayaran."
                  columns={[
                    { key: "name", header: "Metode", cell: (row) => row.name },
                    {
                      key: "payment",
                      header: "Bayar",
                      className: "text-right",
                      cell: (row) => (
                        <span className="tabular-nums">
                          {formatRupiah(Number(row.paymentTotal))}
                        </span>
                      ),
                    },
                    {
                      key: "refund",
                      header: "Refund",
                      className: "text-right",
                      cell: (row) => (
                        <span className="tabular-nums">
                          {formatRupiah(Number(row.refundTotal))}
                        </span>
                      ),
                    },
                    {
                      key: "net",
                      header: "Net",
                      className: "text-right",
                      cell: (row) => (
                        <span className="font-medium tabular-nums">
                          {formatRupiah(Number(row.netTotal))}
                        </span>
                      ),
                    },
                  ]}
                />
              </CardContent>
            </Card>

            <Card className="gap-3 py-4">
              <CardHeader className="px-4">
                <CardTitle className="text-base">Per Kasir</CardTitle>
              </CardHeader>
              <CardContent className="px-4">
                <DataTable
                  loading={byCashier.isLoading}
                  rows={byCashier.data}
                  rowKey={(row) => row.cashierUserId}
                  empty="Belum ada transaksi."
                  columns={[
                    {
                      key: "name",
                      header: "Kasir",
                      cell: (row) => row.cashierName,
                    },
                    {
                      key: "count",
                      header: "Transaksi",
                      className: "text-right",
                      cell: (row) => row.transactionCount,
                    },
                    {
                      key: "total",
                      header: "Total",
                      className: "text-right",
                      cell: (row) => (
                        <span className="font-medium tabular-nums">
                          {formatRupiah(Number(row.total))}
                        </span>
                      ),
                    },
                  ]}
                />
              </CardContent>
            </Card>
          </div>

          <Card className="gap-3 py-4">
            <CardHeader className="px-4">
              <CardTitle className="text-base">Per Produk</CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <DataTable
                loading={byProduct.isLoading}
                rows={byProduct.data}
                rowKey={(row) => row.productId}
                empty="Belum ada penjualan produk."
                columns={[
                  {
                    key: "product",
                    header: "Produk",
                    cell: (row) => (
                      <span className="font-medium">{row.productName}</span>
                    ),
                  },
                  {
                    key: "sold",
                    header: "Terjual",
                    className: "text-right",
                    cell: (row) => row.qtySold,
                  },
                  {
                    key: "refunded",
                    header: "Refund",
                    className: "text-right",
                    cell: (row) => row.qtyRefunded,
                  },
                  {
                    key: "total",
                    header: "Total",
                    className: "text-right",
                    cell: (row) => (
                      <span className="font-medium tabular-nums">
                        {formatRupiah(Number(row.lineTotal))}
                      </span>
                    ),
                  },
                  {
                    key: "tx",
                    header: "Transaksi",
                    className: "text-right",
                    cell: (row) => row.transactionCount,
                  },
                ]}
              />
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
