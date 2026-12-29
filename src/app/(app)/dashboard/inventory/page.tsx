"use client";

import { useState } from "react";
import { Plus, Search } from "lucide-react";
import { toast } from "sonner";

import { DataTable } from "~/components/app/data-table";
import { FormField, selectClassName } from "~/components/app/form-field";
import { PageHeader } from "~/components/app/page-header";
import { StatCard } from "~/components/app/stat-card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

export default function InventoryPage() {
  const { merchantId, outletId: membershipOutletId, can } = useActiveMerchant();
  const utils = api.useUtils();

  const [filterOutletId, setFilterOutletId] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    outletId: "",
    productId: "",
    type: "ADJUSTMENT_IN" as "ADJUSTMENT_IN" | "ADJUSTMENT_OUT",
    qty: "",
    reason: "",
    notes: "",
  });

  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const products = api.catalog.listProducts.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 100 },
    { enabled: Boolean(merchantId) },
  );

  const effectiveOutletId = filterOutletId || undefined;

  const balances = api.inventory.list.useQuery(
    {
      merchantId: merchantId ?? "",
      outletId: effectiveOutletId,
      search: search || undefined,
      page: 1,
      pageSize: 50,
    },
    { enabled: Boolean(merchantId) },
  );
  const lowStock = api.inventory.list.useQuery(
    {
      merchantId: merchantId ?? "",
      outletId: effectiveOutletId,
      lowStockOnly: true,
      page: 1,
      pageSize: 1,
    },
    { enabled: Boolean(merchantId) },
  );
  const movements = api.inventory.movements.useQuery(
    {
      merchantId: merchantId ?? "",
      outletId: effectiveOutletId,
      page: 1,
      pageSize: 20,
    },
    { enabled: Boolean(merchantId) },
  );

  const adjust = api.inventory.adjust.useMutation({
    onSuccess: async () => {
      toast.success("Stok berhasil disesuaikan");
      setForm((current) => ({
        ...current,
        productId: "",
        qty: "",
        reason: "",
        notes: "",
      }));
      setOpen(false);
      await utils.inventory.list.invalidate();
      await utils.inventory.movements.invalidate();
      await utils.catalog.listProducts.invalidate();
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

  const canAdjust = can("inventory.adjust");
  const selectedOutletId =
    form.outletId || membershipOutletId || outlets.data?.[0]?.id || "";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventori"
        description="Saldo stok per outlet dan riwayat mutasi."
        actions={
          canAdjust ? (
            <Button
              onClick={() => {
                setForm((current) => ({
                  ...current,
                  outletId: selectedOutletId,
                }));
                setOpen(true);
              }}
            >
              <Plus className="size-4" />
              Penyesuaian Stok
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Baris saldo stok" value={balances.data?.total ?? 0} />
        <StatCard
          label="Stok rendah"
          value={lowStock.data?.total ?? 0}
          hint="Saldo di bawah stok minimum"
        />
        <StatCard label="Riwayat mutasi" value={movements.data?.total ?? 0} />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Cari nama / SKU"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <select
          aria-label="Filter outlet"
          className={`${selectClassName} w-auto`}
          value={filterOutletId}
          onChange={(event) => setFilterOutletId(event.target.value)}
        >
          <option value="">Semua outlet</option>
          {outlets.data?.map((outlet) => (
            <option key={outlet.id} value={outlet.id}>
              {outlet.name}
            </option>
          ))}
        </select>
      </div>

      <Tabs defaultValue="balances">
        <TabsList>
          <TabsTrigger value="balances">Saldo Stok</TabsTrigger>
          <TabsTrigger value="movements">Riwayat Mutasi</TabsTrigger>
        </TabsList>

        <TabsContent value="balances">
          <DataTable
            loading={balances.isLoading}
            rows={balances.data?.items}
            rowKey={(balance) => balance.id}
            empty="Belum ada data stok."
            columns={[
              {
                key: "outlet",
                header: "Outlet",
                cell: (balance) => balance.outletName,
              },
              {
                key: "product",
                header: "Produk",
                cell: (balance) => (
                  <div>
                    <p className="font-medium">{balance.productName}</p>
                    <p className="font-mono text-xs text-muted-foreground">
                      {balance.productSku}
                    </p>
                  </div>
                ),
              },
              {
                key: "qty",
                header: "Stok",
                className: "text-right",
                cell: (balance) => (
                  <span className="font-medium tabular-nums">
                    {balance.qtyOnHand} {balance.unit}
                  </span>
                ),
              },
              {
                key: "min",
                header: "Min",
                className: "text-right",
                cell: (balance) => balance.minStock,
              },
              {
                key: "status",
                header: "Status",
                cell: (balance) => (
                  <StatusBadge
                    status={balance.isLowStock ? "LOW_STOCK" : "SAFE"}
                  />
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="movements">
          <DataTable
            loading={movements.isLoading}
            rows={movements.data?.items}
            rowKey={(movement) => movement.id}
            empty="Belum ada mutasi stok."
            columns={[
              {
                key: "time",
                header: "Waktu",
                cell: (movement) => (
                  <span className="text-xs">
                    {new Date(movement.createdAt).toLocaleString("id-ID")}
                  </span>
                ),
              },
              {
                key: "type",
                header: "Tipe",
                cell: (movement) => (
                  <span className="text-xs font-medium">{movement.type}</span>
                ),
              },
              {
                key: "product",
                header: "Produk",
                cell: (movement) => (
                  <div>
                    <p>{movement.productName}</p>
                    <p className="text-xs text-muted-foreground">
                      {movement.outletName}
                    </p>
                  </div>
                ),
              },
              {
                key: "qty",
                header: "Qty",
                className: "text-right",
                cell: (movement) => (
                  <span className="tabular-nums">{movement.qty}</span>
                ),
              },
              {
                key: "balance",
                header: "Saldo",
                className: "text-right",
                cell: (movement) => (
                  <span className="tabular-nums">{movement.balanceAfter}</span>
                ),
              },
              {
                key: "notes",
                header: "Catatan",
                cell: (movement) => movement.notes ?? "-",
              },
            ]}
          />
        </TabsContent>
      </Tabs>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Penyesuaian Stok</DialogTitle>
            <DialogDescription>
              Setiap perubahan stok tercatat di ledger mutasi.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              adjust.mutate({
                merchantId,
                outletId: selectedOutletId,
                productId: form.productId,
                type: form.type,
                qty: form.qty,
                reason: form.reason,
                notes: form.notes || undefined,
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Outlet" htmlFor="adjust-outlet">
                <select
                  id="adjust-outlet"
                  className={selectClassName}
                  value={selectedOutletId}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, outletId: event.target.value }))
                  }
                  required
                >
                  <option value="">Pilih outlet</option>
                  {outlets.data?.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Produk" htmlFor="adjust-product">
                <select
                  id="adjust-product"
                  className={selectClassName}
                  value={form.productId}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, productId: event.target.value }))
                  }
                  required
                >
                  <option value="">Pilih produk</option>
                  {products.data?.items
                    .filter((product) => product.trackStock)
                    .map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} ({product.sku})
                      </option>
                    ))}
                </select>
              </FormField>
              <FormField label="Tipe" htmlFor="adjust-type">
                <select
                  id="adjust-type"
                  className={selectClassName}
                  value={form.type}
                  onChange={(event) =>
                    setForm((f) => ({
                      ...f,
                      type: event.target.value as
                        "ADJUSTMENT_IN" | "ADJUSTMENT_OUT",
                    }))
                  }
                >
                  <option value="ADJUSTMENT_IN">Tambah (IN)</option>
                  <option value="ADJUSTMENT_OUT">Kurangi (OUT)</option>
                </select>
              </FormField>
              <FormField label="Qty" htmlFor="adjust-qty">
                <Input
                  id="adjust-qty"
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={form.qty}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, qty: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="Alasan" htmlFor="adjust-reason">
                <Input
                  id="adjust-reason"
                  value={form.reason}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, reason: event.target.value }))
                  }
                  required
                />
              </FormField>
              <FormField label="Catatan (opsional)" htmlFor="adjust-notes">
                <Input
                  id="adjust-notes"
                  value={form.notes}
                  onChange={(event) =>
                    setForm((f) => ({ ...f, notes: event.target.value }))
                  }
                />
              </FormField>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Batal
              </Button>
              <Button
                type="submit"
                disabled={
                  adjust.isPending || !selectedOutletId || !form.productId
                }
              >
                {adjust.isPending ? "Menyimpan..." : "Simpan"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
