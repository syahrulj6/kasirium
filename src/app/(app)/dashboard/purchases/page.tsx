"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ConfirmDialog } from "~/components/app/confirm-dialog";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { formatRupiah } from "~/lib/format";
import { useActiveMerchant } from "~/modules/auth/use-active-merchant";
import { api } from "~/trpc/react";

type PurchaseItemForm = {
  productId: string;
  qtyOrdered: string;
  unitCost: string;
};

export default function PurchasesPage() {
  const { merchantId, outletId: defaultOutletId, can } = useActiveMerchant();
  const utils = api.useUtils();
  const canManage = can("inventory.purchase");

  const [supplierOpen, setSupplierOpen] = useState(false);
  const [supplierForm, setSupplierForm] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
  });
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(
    null,
  );
  const [cancelPurchaseId, setCancelPurchaseId] = useState<string | null>(null);
  const [receiveForm, setReceiveForm] = useState<Record<string, string>>({});
  const [returnForm, setReturnForm] = useState<
    Record<string, { qty: string; reason: string }>
  >({});
  const [purchaseForm, setPurchaseForm] = useState({
    outletId: "",
    supplierId: "",
    notes: "",
    items: [
      { productId: "", qtyOrdered: "1", unitCost: "0" },
    ] as PurchaseItemForm[],
  });

  const outlets = api.merchant.outlets.useQuery(
    { merchantId: merchantId ?? "" },
    { enabled: Boolean(merchantId) },
  );
  const suppliers = api.purchase.listSuppliers.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 100 },
    { enabled: Boolean(merchantId) },
  );
  const products = api.catalog.listProducts.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 100 },
    { enabled: Boolean(merchantId) },
  );
  const purchases = api.purchase.list.useQuery(
    { merchantId: merchantId ?? "", page: 1, pageSize: 50 },
    { enabled: Boolean(merchantId) },
  );
  const purchaseDetail = api.purchase.get.useQuery(
    { merchantId: merchantId ?? "", purchaseId: selectedPurchaseId ?? "" },
    { enabled: Boolean(merchantId && selectedPurchaseId) },
  );

  const createSupplier = api.purchase.createSupplier.useMutation({
    onSuccess: async () => {
      toast.success("Supplier ditambahkan");
      setSupplierForm({ name: "", phone: "", email: "", address: "" });
      setSupplierOpen(false);
      await utils.purchase.listSuppliers.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const createPurchase = api.purchase.create.useMutation({
    onSuccess: async () => {
      toast.success("Purchase order dibuat");
      setPurchaseOpen(false);
      setPurchaseForm({
        outletId: "",
        supplierId: "",
        notes: "",
        items: [{ productId: "", qtyOrdered: "1", unitCost: "0" }],
      });
      await utils.purchase.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const receivePurchase = api.purchase.receive.useMutation({
    onSuccess: async () => {
      toast.success("Penerimaan barang dicatat");
      setReceiveForm({});
      await utils.purchase.list.invalidate();
      await utils.purchase.get.invalidate();
      await utils.inventory.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const cancelPurchase = api.purchase.cancel.useMutation({
    onSuccess: async () => {
      toast.success("Purchase order dibatalkan");
      setCancelPurchaseId(null);
      await utils.purchase.list.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const returnPurchase = api.purchase.return.useMutation({
    onSuccess: async () => {
      toast.success("Retur pembelian dicatat");
      setReturnForm({});
      await utils.purchase.list.invalidate();
      await utils.purchase.get.invalidate();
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

  const detail = purchaseDetail.data;
  const formOutletId =
    purchaseForm.outletId || defaultOutletId || outlets.data?.[0]?.id || "";
  const totalPreview = purchaseForm.items.reduce(
    (sum, item) =>
      sum + Number(item.qtyOrdered || 0) * Number(item.unitCost || 0),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pembelian"
        description="Supplier dan purchase order untuk penerimaan stok."
        actions={
          canManage ? (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setSupplierOpen(true)}>
                Supplier
              </Button>
              <Button onClick={() => setPurchaseOpen(true)}>
                <Plus className="size-4" />
                Purchase Order
              </Button>
            </div>
          ) : null
        }
      />

      <Tabs defaultValue="orders">
        <TabsList>
          <TabsTrigger value="orders">
            Purchase Order ({purchases.data?.total ?? 0})
          </TabsTrigger>
          <TabsTrigger value="suppliers">
            Supplier ({suppliers.data?.total ?? 0})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="orders">
          <DataTable
            loading={purchases.isLoading}
            rows={purchases.data?.items}
            rowKey={(purchase) => purchase.id}
            empty="Belum ada purchase order."
            columns={[
              {
                key: "no",
                header: "Nomor",
                cell: (purchase) => (
                  <div>
                    <p className="font-mono text-xs font-medium">
                      {purchase.purchaseNo}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {purchase.outletName}
                      {purchase.supplierName
                        ? ` · ${purchase.supplierName}`
                        : ""}
                    </p>
                  </div>
                ),
              },
              {
                key: "date",
                header: "Tanggal",
                cell: (purchase) => (
                  <span className="text-xs">
                    {new Date(purchase.createdAt).toLocaleDateString("id-ID")}
                  </span>
                ),
              },
              {
                key: "total",
                header: "Total",
                className: "text-right",
                cell: (purchase) => (
                  <span className="font-medium tabular-nums">
                    {formatRupiah(Number(purchase.total))}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                cell: (purchase) => <StatusBadge status={purchase.status} />,
              },
              {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (purchase) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedPurchaseId(purchase.id);
                      setReceiveForm({});
                    }}
                  >
                    Detail
                  </Button>
                ),
              },
            ]}
          />
        </TabsContent>

        <TabsContent value="suppliers">
          <DataTable
            loading={suppliers.isLoading}
            rows={suppliers.data?.items}
            rowKey={(supplier) => supplier.id}
            empty="Belum ada supplier."
            columns={[
              {
                key: "name",
                header: "Nama",
                cell: (supplier) => (
                  <div>
                    <p className="font-medium">{supplier.name}</p>
                    {supplier.address && (
                      <p className="text-xs text-muted-foreground">
                        {supplier.address}
                      </p>
                    )}
                  </div>
                ),
              },
              {
                key: "phone",
                header: "Telepon",
                cell: (supplier) => supplier.phone ?? "-",
              },
              {
                key: "email",
                header: "Email",
                cell: (supplier) => supplier.email ?? "-",
              },
              {
                key: "status",
                header: "Status",
                cell: (supplier) => (
                  <StatusBadge
                    status={supplier.isActive ? "ACTIVE" : "SUSPENDED"}
                  />
                ),
              },
            ]}
          />
        </TabsContent>
      </Tabs>

      <Sheet
        open={Boolean(selectedPurchaseId)}
        onOpenChange={(open) => !open && setSelectedPurchaseId(null)}
      >
        <SheetContent
          side="right"
          className="w-full overflow-y-auto sm:max-w-2xl"
        >
          {detail ? (
            <>
              <SheetHeader>
                <SheetTitle>{detail.purchaseNo}</SheetTitle>
                <SheetDescription>
                  {detail.outletName} ·{" "}
                  {detail.supplierName ?? "Tanpa supplier"} ·{" "}
                  {formatRupiah(Number(detail.total))}
                </SheetDescription>
              </SheetHeader>
              <div className="space-y-4 px-4 pb-6 text-sm">
                <StatusBadge status={detail.status} />
                <div className="rounded-lg border">
                  {detail.items.map((item) => {
                    const remaining =
                      Number(item.qtyOrdered) - Number(item.qtyReceived);
                    const canReceive =
                      canManage &&
                      (detail.status === "ORDERED" ||
                        detail.status === "PARTIAL") &&
                      remaining > 0;
                    const returnable = Math.max(
                      0,
                      Number(item.qtyReceived) - Number(item.qtyReturned),
                    );
                    const canReturn =
                      canManage &&
                      (detail.status === "RECEIVED" ||
                        detail.status === "PARTIAL") &&
                      returnable > 0;
                    const currentReturn = returnForm[item.id] ?? {
                      qty: "",
                      reason: "",
                    };
                    return (
                      <div
                        key={item.id}
                        className="space-y-2 border-b p-3 last:border-0"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-medium">{item.productName}</p>
                            <p className="text-xs text-muted-foreground">
                              {item.productSku} · dipesan {item.qtyOrdered} ·
                              diterima {item.qtyReceived} · retur{" "}
                              {item.qtyReturned} ·{" "}
                              {formatRupiah(Number(item.unitCost))}
                            </p>
                          </div>
                          {canReceive && (
                            <Input
                              type="number"
                              min="0"
                              max={remaining}
                              step="0.001"
                              placeholder={`Sisa ${remaining}`}
                              className="h-8 w-28"
                              value={receiveForm[item.id] ?? ""}
                              onChange={(event) =>
                                setReceiveForm((f) => ({
                                  ...f,
                                  [item.id]: event.target.value,
                                }))
                              }
                            />
                          )}
                        </div>
                        {canReturn && (
                          <div className="grid gap-2 sm:grid-cols-[100px_1fr]">
                            <Input
                              type="number"
                              min="0"
                              max={returnable}
                              step="0.001"
                              placeholder={`Retur (maks ${returnable})`}
                              value={currentReturn.qty}
                              onChange={(event) =>
                                setReturnForm((f) => ({
                                  ...f,
                                  [item.id]: {
                                    ...currentReturn,
                                    qty: event.target.value,
                                  },
                                }))
                              }
                            />
                            <Input
                              placeholder="Alasan retur"
                              value={currentReturn.reason}
                              onChange={(event) =>
                                setReturnForm((f) => ({
                                  ...f,
                                  [item.id]: {
                                    ...currentReturn,
                                    reason: event.target.value,
                                  },
                                }))
                              }
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {canManage &&
                  (detail.status === "ORDERED" ||
                    detail.status === "PARTIAL") && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={receivePurchase.isPending}
                        onClick={() => {
                          const items = Object.entries(receiveForm)
                            .filter(([, qty]) => Number(qty) > 0)
                            .map(([purchaseItemId, qtyReceived]) => ({
                              purchaseItemId,
                              qtyReceived,
                            }));
                          if (items.length === 0) {
                            toast.error("Isi qty diterima terlebih dahulu");
                            return;
                          }
                          receivePurchase.mutate({
                            merchantId,
                            purchaseId: detail.id,
                            items,
                          });
                        }}
                      >
                        {receivePurchase.isPending
                          ? "Menyimpan..."
                          : "Terima Barang"}
                      </Button>
                      <Button
                        variant="outline"
                        className="text-destructive"
                        onClick={() => setCancelPurchaseId(detail.id)}
                      >
                        Batalkan PO
                      </Button>
                    </div>
                  )}
                {canManage &&
                  (detail.status === "RECEIVED" ||
                    detail.status === "PARTIAL") && (
                    <Button
                      variant="outline"
                      className="text-destructive"
                      disabled={returnPurchase.isPending}
                      onClick={() => {
                        const items = Object.entries(returnForm)
                          .filter(
                            ([, value]) =>
                              Number(value.qty) > 0 &&
                              value.reason.trim().length >= 3,
                          )
                          .map(([purchaseItemId, value]) => ({
                            purchaseItemId,
                            qty: value.qty,
                            reason: value.reason,
                          }));
                        if (items.length === 0) {
                          toast.error(
                            "Isi qty dan alasan retur (min 3 karakter)",
                          );
                          return;
                        }
                        returnPurchase.mutate({
                          merchantId,
                          purchaseId: detail.id,
                          items,
                        });
                      }}
                    >
                      {returnPurchase.isPending
                        ? "Memproses..."
                        : "Retur Barang"}
                    </Button>
                  )}
              </div>
            </>
          ) : (
            <div className="p-6 text-sm text-muted-foreground">Memuat...</div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={supplierOpen} onOpenChange={setSupplierOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Supplier</DialogTitle>
            <DialogDescription>
              Data supplier untuk purchase order.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createSupplier.mutate({
                merchantId,
                name: supplierForm.name,
                phone: supplierForm.phone || undefined,
                email: supplierForm.email || undefined,
                address: supplierForm.address || undefined,
              });
            }}
          >
            <FormField label="Nama" htmlFor="supplier-name">
              <Input
                id="supplier-name"
                value={supplierForm.name}
                onChange={(event) =>
                  setSupplierForm((f) => ({ ...f, name: event.target.value }))
                }
                required
              />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Telepon" htmlFor="supplier-phone">
                <Input
                  id="supplier-phone"
                  value={supplierForm.phone}
                  onChange={(event) =>
                    setSupplierForm((f) => ({
                      ...f,
                      phone: event.target.value,
                    }))
                  }
                />
              </FormField>
              <FormField label="Email" htmlFor="supplier-email">
                <Input
                  id="supplier-email"
                  type="email"
                  value={supplierForm.email}
                  onChange={(event) =>
                    setSupplierForm((f) => ({
                      ...f,
                      email: event.target.value,
                    }))
                  }
                />
              </FormField>
            </div>
            <FormField label="Alamat" htmlFor="supplier-address">
              <Input
                id="supplier-address"
                value={supplierForm.address}
                onChange={(event) =>
                  setSupplierForm((f) => ({
                    ...f,
                    address: event.target.value,
                  }))
                }
              />
            </FormField>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSupplierOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createSupplier.isPending}>
                Simpan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={purchaseOpen} onOpenChange={setPurchaseOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Buat Purchase Order</DialogTitle>
            <DialogDescription>
              PO dibuat dengan status ORDERED dan dapat diterima sebagian.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              createPurchase.mutate({
                merchantId,
                outletId: formOutletId,
                supplierId: purchaseForm.supplierId || null,
                notes: purchaseForm.notes || undefined,
                items: purchaseForm.items.map((item) => ({
                  productId: item.productId,
                  qtyOrdered: item.qtyOrdered,
                  unitCost: item.unitCost,
                })),
              });
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Outlet" htmlFor="po-outlet">
                <select
                  id="po-outlet"
                  className={selectClassName}
                  value={formOutletId}
                  onChange={(event) =>
                    setPurchaseForm((f) => ({
                      ...f,
                      outletId: event.target.value,
                    }))
                  }
                  required
                >
                  {outlets.data?.map((outlet) => (
                    <option key={outlet.id} value={outlet.id}>
                      {outlet.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Supplier (opsional)" htmlFor="po-supplier">
                <select
                  id="po-supplier"
                  className={selectClassName}
                  value={purchaseForm.supplierId}
                  onChange={(event) =>
                    setPurchaseForm((f) => ({
                      ...f,
                      supplierId: event.target.value,
                    }))
                  }
                >
                  <option value="">Tanpa supplier</option>
                  {suppliers.data?.items.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Item</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setPurchaseForm((f) => ({
                      ...f,
                      items: [
                        ...f.items,
                        { productId: "", qtyOrdered: "1", unitCost: "0" },
                      ],
                    }))
                  }
                >
                  <Plus className="size-3.5" />
                  Tambah Item
                </Button>
              </div>
              {purchaseForm.items.map((item, index) => (
                <div
                  key={index}
                  className="grid gap-2 sm:grid-cols-[1fr_90px_110px_36px]"
                >
                  <select
                    aria-label={`Produk ${index + 1}`}
                    className={selectClassName}
                    value={item.productId}
                    onChange={(event) =>
                      setPurchaseForm((f) => ({
                        ...f,
                        items: f.items.map((row, i) =>
                          i === index
                            ? { ...row, productId: event.target.value }
                            : row,
                        ),
                      }))
                    }
                    required
                  >
                    <option value="">Pilih produk</option>
                    {products.data?.items.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} ({product.sku})
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    min="0.001"
                    step="0.001"
                    placeholder="Qty"
                    value={item.qtyOrdered}
                    onChange={(event) =>
                      setPurchaseForm((f) => ({
                        ...f,
                        items: f.items.map((row, i) =>
                          i === index
                            ? { ...row, qtyOrdered: event.target.value }
                            : row,
                        ),
                      }))
                    }
                    required
                  />
                  <Input
                    type="number"
                    min="0"
                    placeholder="Harga"
                    value={item.unitCost}
                    onChange={(event) =>
                      setPurchaseForm((f) => ({
                        ...f,
                        items: f.items.map((row, i) =>
                          i === index
                            ? { ...row, unitCost: event.target.value }
                            : row,
                        ),
                      }))
                    }
                    required
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={purchaseForm.items.length <= 1}
                    onClick={() =>
                      setPurchaseForm((f) => ({
                        ...f,
                        items: f.items.filter((_, i) => i !== index),
                      }))
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
            <FormField label="Catatan (opsional)" htmlFor="po-notes">
              <Input
                id="po-notes"
                value={purchaseForm.notes}
                onChange={(event) =>
                  setPurchaseForm((f) => ({ ...f, notes: event.target.value }))
                }
              />
            </FormField>
            <div className="flex items-center justify-between border-t pt-3 text-sm">
              <span className="text-muted-foreground">Total estimasi</span>
              <span className="text-base font-semibold tabular-nums">
                {formatRupiah(totalPreview)}
              </span>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setPurchaseOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={createPurchase.isPending}>
                {createPurchase.isPending ? "Menyimpan..." : "Buat PO"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(cancelPurchaseId)}
        onOpenChange={(open) => !open && setCancelPurchaseId(null)}
        title="Batalkan purchase order?"
        description="PO yang belum diterima dapat dibatalkan."
        confirmLabel="Batalkan PO"
        onConfirm={() => {
          if (cancelPurchaseId) {
            cancelPurchase.mutate({
              merchantId,
              purchaseId: cancelPurchaseId,
            });
          }
        }}
      />
    </div>
  );
}
