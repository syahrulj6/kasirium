"use client";

import { useState } from "react";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatCard } from "~/components/app/stat-card";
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

  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled },
  );

  const input = {
    merchantId: merchantId ?? "",
    outletId: outletId || undefined,
    dateFrom: new Date(`${dateFrom}T00:00:00`).toISOString(),
    dateTo: new Date(`${dateTo}T23:59:59`).toISOString(),
  };

  const summary = api.reporting.summary.useQuery(input, { enabled });
  const byPayment = api.reporting.byPaymentMethod.useQuery(input, { enabled });
  const byProduct = api.reporting.byProduct.useQuery(input, { enabled });
  const byCashier = api.reporting.byCashier.useQuery(input, { enabled });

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
    </div>
  );
}
