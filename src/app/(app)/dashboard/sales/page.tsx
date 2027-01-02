"use client";

import Link from "next/link";
import { useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatusBadge } from "~/components/app/status-badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function SalesPage() {
  const { merchantId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [selectedSaleId, setSelectedSaleId] = useState<string | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);
  const [refundOpen, setRefundOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [refundForm, setRefundForm] = useState({
    saleItemId: "",
    qty: "1",
    reason: "",
    paymentMethodId: "",
    restock: true,
  });

  const sales = api.sales.list.useQuery(
    {
      merchantId: merchantId ?? "",
      search: search || undefined,
      status: (status || undefined) as
        | "UNPAID"
        | "PARTIAL"
        | "PAID"
        | "VOID"
        | "REFUNDED"
        | "PARTIALLY_REFUNDED"
        | undefined,
      page: 1,
      pageSize: 50,
    },
    { enabled: Boolean(merchantId) },
  );

  const saleDetail = api.sales.get.useQuery(
    { merchantId: merchantId ?? "", saleId: selectedSaleId ?? "" },
    { enabled: Boolean(merchantId && selectedSaleId) },
  );
  const methods = api.catalog.listPaymentMethods.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );

  const voidSale = api.sales.void.useMutation({
    onSuccess: async () => {
      toast.success("Penjualan di-void");
      setVoidReason("");
      setVoidOpen(false);
      await utils.sales.list.invalidate();
      await utils.sales.get.invalidate();
      await utils.inventory.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const refundSale = api.sales.refund.useMutation({
    onSuccess: async () => {
      toast.success("Refund berhasil");
      setRefundForm({
        saleItemId: "",
        qty: "1",
        reason: "",
        paymentMethodId: "",
        restock: true,
      });
      setRefundOpen(false);
      await utils.sales.list.invalidate();
      await utils.sales.get.invalidate();
      await utils.inventory.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  if (!merchantId) {
    return (
      <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
        Belum ada merchant. Buka menu Onboarding terlebih dahulu.
      </div>
    );
  }

  const detail = saleDetail.data;
  const selectedItem = detail?.items.find(
    (item) => item.id === refundForm.saleItemId,
  );
  const refundableItems =
    detail?.items.filter(
      (item) => Number(item.refundedQty) < Number(item.qty),
    ) ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Penjualan"
        description="Riwayat transaksi, detail pembayaran, void, dan refund."
      />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Cari nomor struk"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <select
          aria-label="Filter status"
          className={`${selectClassName} w-auto`}
          value={status}
          onChange={(event) => setStatus(event.target.value)}
        >
          <option value="">Semua status</option>
          <option value="PAID">Lunas</option>
          <option value="PENDING_PAYMENT">Menunggu Pembayaran</option>
          <option value="PARTIAL">Sebagian</option>
          <option value="UNPAID">Belum Bayar</option>
          <option value="VOID">Batal</option>
          <option value="REFUNDED">Refund</option>
          <option value="PARTIALLY_REFUNDED">Refund Sebagian</option>
        </select>
      </div>

      <DataTable
        loading={sales.isLoading}
        rows={sales.data?.items}
        rowKey={(sale) => sale.id}
        empty="Belum ada penjualan."
        columns={[
          {
            key: "receipt",
            header: "Struk",
            cell: (sale) => (
              <div>
                <p className="font-mono text-xs font-medium">
                  {sale.receiptNo}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(sale.soldAt).toLocaleString("id-ID")}
                </p>
              </div>
            ),
          },
          {
            key: "meta",
            header: "Outlet / Kasir",
            cell: (sale) => (
              <div>
                <p>{sale.outletName}</p>
                <p className="text-xs text-muted-foreground">
                  {sale.cashierName}
                </p>
              </div>
            ),
          },
          {
            key: "customer",
            header: "Pelanggan",
            cell: (sale) => sale.customerName ?? "-",
          },
          {
            key: "total",
            header: "Total",
            className: "text-right",
            cell: (sale) => (
              <span className="font-medium tabular-nums">
                {formatRupiah(Number(sale.total))}
              </span>
            ),
          },
          {
            key: "status",
            header: "Status",
            cell: (sale) => <StatusBadge status={sale.status} />,
          },
          {
            key: "actions",
            header: "",
            className: "text-right",
            cell: (sale) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedSaleId(sale.id)}
              >
                Detail
              </Button>
            ),
          },
        ]}
      />

      <Sheet
        open={Boolean(selectedSaleId)}
        onOpenChange={(open) => !open && setSelectedSaleId(null)}
      >
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:max-w-2xl"
        >
          {detail ? (
            <>
              <SheetHeader>
                <SheetTitle>Detail {detail.receiptNo}</SheetTitle>
                <SheetDescription>
                  {detail.outletName} · {detail.cashierName} ·{" "}
                  {new Date(detail.soldAt).toLocaleString("id-ID")}
                </SheetDescription>
              </SheetHeader>

              <div className="space-y-5 px-4 pb-6 text-sm">
                <div className="flex items-center justify-between">
                  <StatusBadge status={detail.status} />
                  <div className="text-right">
                    <p className="text-xs text-muted-foreground">Total</p>
                    <p className="text-lg font-semibold tabular-nums">
                      {formatRupiah(Number(detail.total))}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border">
                  {detail.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-3 border-b p-3 last:border-0"
                    >
                      <div>
                        <p className="font-medium">{item.productName}</p>
                        <p className="text-xs text-muted-foreground">
                          {item.qty} × {formatRupiah(Number(item.unitPrice))}
                          {item.discountTotal !== "0" &&
                            ` · diskon ${formatRupiah(Number(item.discountTotal))}`}
                          {item.taxTotal !== "0" &&
                            ` · pajak ${formatRupiah(Number(item.taxTotal))}`}
                          {item.refundedQty !== "0" &&
                            ` · refund ${item.refundedQty}`}
                        </p>
                      </div>
                      <p className="font-medium tabular-nums">
                        {formatRupiah(Number(item.lineTotal))}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <p className="font-semibold">Pembayaran</p>
                  {detail.payments.map((payment) => (
                    <div
                      key={payment.id}
                      className="flex items-center justify-between text-sm"
                    >
                      <span>
                        {payment.paymentMethodName} ({payment.direction})
                      </span>
                      <span className="tabular-nums">
                        {formatRupiah(Number(payment.amount))}
                        {payment.changeAmount !== "0" &&
                          ` · kembali ${formatRupiah(Number(payment.changeAmount))}`}
                      </span>
                    </div>
                  ))}
                </div>

                {detail.debt && (
                  <div className="rounded-lg border border-warning/50 bg-warning p-3 text-warning-foreground">
                    Sisa piutang{" "}
                    {formatRupiah(Number(detail.debt.remainingAmount))} ·{" "}
                    {detail.debt.status}
                  </div>
                )}

                {detail.refunds.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-semibold">Refund</p>
                    {detail.refunds.map((refund) => (
                      <div
                        key={refund.id}
                        className="flex items-center justify-between rounded-lg border p-3"
                      >
                        <span>
                          {refund.refundNo} · {refund.type}
                        </span>
                        <span className="font-medium tabular-nums">
                          {formatRupiah(Number(refund.total))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 border-t pt-4">
                  <Button asChild variant="outline">
                    <Link
                      href={`/receipt/${detail.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Cetak Struk
                    </Link>
                  </Button>
                  {can("sale.void") &&
                    detail.status !== "VOID" &&
                    detail.refunds.length === 0 && (
                      <Button
                        variant="destructive"
                        onClick={() => setVoidOpen(true)}
                      >
                        Void Penjualan
                      </Button>
                    )}
                  {can("sale.refund") &&
                    detail.status !== "VOID" &&
                    detail.status !== "REFUNDED" &&
                    refundableItems.length > 0 && (
                      <Button
                        variant="outline"
                        onClick={() => setRefundOpen(true)}
                      >
                        Refund Item
                      </Button>
                    )}
                </div>
              </div>
            </>
          ) : (
            <div className="p-6 text-sm text-muted-foreground">Memuat...</div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Void Penjualan</DialogTitle>
            <DialogDescription>
              Stok akan dikembalikan dan pembayaran ditandai dibatalkan.
              Tindakan ini tidak dapat dibatalkan.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!detail) return;
              voidSale.mutate({
                merchantId,
                saleId: detail.id,
                reason: voidReason,
              });
            }}
          >
            <FormField label="Alasan void" htmlFor="void-reason">
              <Input
                id="void-reason"
                value={voidReason}
                onChange={(event) => setVoidReason(event.target.value)}
                required
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setVoidOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                variant="destructive"
                disabled={voidSale.isPending || voidReason.length < 3}
              >
                {voidSale.isPending ? "Memproses..." : "Void"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={refundOpen} onOpenChange={setRefundOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Refund Item</DialogTitle>
            <DialogDescription>
              Pilih item dan qty yang dikembalikan.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!detail) return;
              refundSale.mutate({
                merchantId,
                outletId: detail.outletId,
                saleId: detail.id,
                items: [
                  { saleItemId: refundForm.saleItemId, qty: refundForm.qty },
                ],
                reason: refundForm.reason,
                restock: refundForm.restock,
                paymentMethodId: refundForm.paymentMethodId,
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Item" htmlFor="refund-item">
                <select
                  id="refund-item"
                  className={selectClassName}
                  value={refundForm.saleItemId}
                  onChange={(event) =>
                    setRefundForm((f) => ({
                      ...f,
                      saleItemId: event.target.value,
                      qty:
                        detail?.items.find(
                          (item) => item.id === event.target.value,
                        )?.qty ?? "1",
                    }))
                  }
                  required
                >
                  <option value="">Pilih item</option>
                  {refundableItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.productName} ({item.qty} × {item.unitPrice})
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Qty refund" htmlFor="refund-qty">
                <Input
                  id="refund-qty"
                  type="number"
                  min="0.001"
                  step="0.001"
                  max={
                    selectedItem
                      ? Number(selectedItem.qty) -
                        Number(selectedItem.refundedQty)
                      : undefined
                  }
                  value={refundForm.qty}
                  onChange={(event) =>
                    setRefundForm((f) => ({ ...f, qty: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="Alasan" htmlFor="refund-reason">
                <Input
                  id="refund-reason"
                  value={refundForm.reason}
                  onChange={(event) =>
                    setRefundForm((f) => ({ ...f, reason: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="Metode refund" htmlFor="refund-method">
                <select
                  id="refund-method"
                  className={selectClassName}
                  value={refundForm.paymentMethodId}
                  onChange={(event) =>
                    setRefundForm((f) => ({
                      ...f,
                      paymentMethodId: event.target.value,
                    }))
                  }
                  required
                >
                  <option value="">Pilih metode</option>
                  {methods.data
                    ?.filter((method) => method.type !== "CREDIT")
                    .map((method) => (
                      <option key={method.id} value={method.id}>
                        {method.name}
                      </option>
                    ))}
                </select>
              </FormField>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={refundForm.restock}
                onChange={(event) =>
                  setRefundForm((f) => ({
                    ...f,
                    restock: event.target.checked,
                  }))
                }
              />
              Kembalikan stok
            </label>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRefundOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={
                  refundSale.isPending ||
                  !refundForm.saleItemId ||
                  !refundForm.paymentMethodId
                }
              >
                {refundSale.isPending ? "Memproses..." : "Proses Refund"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
